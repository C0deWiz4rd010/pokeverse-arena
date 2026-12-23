import { Injectable, computed, inject } from '@angular/core';
import { titleCase } from '../../core/ui/format';
import { PRESET_LOOKS } from '../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../game/rpg/trainer/look';
import { takeCall } from '../../game/rpg/story';
import { ahead } from '../../game/rpg/movement';
import { clearStarter, rematchOf, refillFromBox, whiteout, wipeVerdict } from '../../game/rpg/battle-outcome';
import { interactionAt } from '../../game/rpg/interact';
import { partyAlive } from '../../game/rpg/party';
import { objectiveFor } from '../../game/rpg/quests';
import { buyItems, sellItems } from '../../game/rpg/shop';
import type { BattleSetup, Direction, ItemId, RpgSave, ScriptNode, TrainerDef } from '../../game/rpg/rpg-types';
import { defaultSave } from '../../game/rpg/save';
import { SELL_TIP, TRAVEL_TIP, introScript, leagueRematchScript, rematchScript } from '../../game/rpg/script';
import { forageDay } from '../../game/rpg/forage';
import { hasLeagueRematch, rematchSetup, rewardOpen } from '../../game/rpg/rematch';
import { markCenter, markVisited, seedVisits } from '../../game/rpg/travel';
import { ActivityService } from './state/activity.service';
import { salvage } from '../../game/rpg/depths/run';
import { DialogueService, type GameEffect } from './state/dialogue.service';
import { DepthsService, type RunScript } from './state/depths.service';
import { EncounterService } from './state/encounter.service';
import { MapService } from './state/map.service';
import { PartyService, type EvoEntry } from './state/party.service';
import { RPG_SEED, RpgStore, type SaveSlot } from './state/rpg-store';
import { WorldService, type StepResult } from './state/world.service';

export type { BattleSetup, EvoEntry, StepResult };
export type { DialogueState } from './state/dialogue.service';
export type { EncounterFx } from './state/encounter.service';
export type { RpgPhase, SlotInfo } from './state/rpg-store';

/** A save's trainer: the own design, else the preset behind `appearance`. */
export function playerLook(g: Pick<RpgSave, 'appearance' | 'look'> | null): TrainerLook {
  return g?.look ?? (PRESET_LOOKS as Record<string, TrainerLook>)[g?.appearance ?? 'boy'] ?? PRESET_LOOKS.boy;
}

/**
 * Classic RPG mode facade: the one service the Adventure's views talk to. State lives in
 * {@link RpgStore}; world, encounters, party and dialogue each have their own service, and whatever
 * needs more than one of them is orchestrated here.
 */
@Injectable({ providedIn: 'root' })
export class RpgService {
  private readonly store = inject(RpgStore);
  private readonly world = inject(WorldService);
  private readonly encounters = inject(EncounterService);
  private readonly team = inject(PartyService);
  private readonly talk = inject(DialogueService);
  private readonly maps = inject(MapService);
  private readonly depths = inject(DepthsService);
  private readonly activity = inject(ActivityService);

  // --- camp, garden, notice boards
  readonly openCamp = this.activity.openCamp.bind(this.activity);
  readonly cook = this.activity.cook.bind(this.activity);
  readonly playAtCamp = this.activity.play.bind(this.activity);
  readonly plantBerry = this.activity.plant.bind(this.activity);
  readonly waterPlot = this.activity.water.bind(this.activity);
  readonly harvestPlot = this.activity.harvest.bind(this.activity);
  readonly claimTask = this.activity.claim.bind(this.activity);
  readonly recordTask = this.activity.recordTask.bind(this.activity);

  // --- world map
  readonly mapOpen = this.maps.mapOpen;
  readonly arriving = this.maps.arriving;
  readonly openMap = this.maps.openMap.bind(this.maps);
  readonly closeMap = this.maps.closeMap.bind(this.maps);
  readonly travel = this.maps.travel.bind(this.maps);
  private readonly seed = inject(RPG_SEED);

  // --- state
  readonly phase = this.store.phase;
  readonly game = this.store.game;
  readonly slot = this.store.slot;
  readonly slots = this.store.slots;
  readonly hasSave = this.store.hasSave;
  readonly toast = this.store.toast;

  readonly map = this.world.map;
  readonly player = this.world.player;
  readonly npcPos = this.world.npcPos;
  readonly mapDirty = this.world.mapDirty;

  readonly battleSetup = this.encounters.battleSetup;
  readonly encounterFx = this.encounters.encounterFx;
  readonly nuzCatchAllowed = this.encounters.nuzCatchAllowed;
  readonly comboHud = this.encounters.comboHud;
  /** A spotted trainer is on the way: no walking, talking or menu until the battle starts. */
  readonly approach = this.encounters.approach;

  readonly party = this.team.party;
  readonly box = this.team.box;
  readonly bag = this.team.bag;
  readonly money = this.team.money;
  readonly badges = this.team.badges;
  readonly evolutions = this.team.evolutions;
  readonly fallen = this.team.fallen;
  /** Partners lost so far (memorial size). */
  readonly fallenCount = computed(() => this.fallen().length);
  /** Whether the active save is a Nuzlocke run. */
  readonly nuzlocke = computed(() => !!this.game()?.nuzlocke);

  readonly dialogue = this.talk.dialogue;
  readonly mood = this.talk.mood;
  readonly panel = this.store.panel;

  /** The chosen preset (character-sheet key); names the player's look until they design their own. */
  readonly appearance = computed(() => this.game()?.appearance ?? 'boy');
  /** What the player looks like: their own design, else the chosen preset. */
  readonly look = computed<TrainerLook>(() => playerLook(this.game()));

  /** Current objective for the on-screen banner. */
  readonly objective = computed<string>(() => objectiveFor(this.game()));

  /** The trainer whose offer to fight is on screen (consumed by the script). */
  private pendingFight: { trainer: TrainerDef; portrait: string } | null = null;
  private choosingStarter = false;

  // --- lifecycle
  newGame(name = 'Red', slot: SaveSlot = this.slot(), nuzlocke = false): void {
    this.slot.set(slot);
    this.encounters.cancelCast();
    this.encounters.cancelApproach();
    this.closeMap();
    this.store.panel.set(null);
    this.store.commit(seedVisits(defaultSave(name, nuzlocke, this.seed())));
    this.world.reset();
    this.phase.set('overworld');
    // Guided intro → choose a starter immediately (no hunting for the Lab).
    this.runScript(introScript(nuzlocke));
  }

  continue(slot: SaveSlot = this.slot()): void {
    this.slot.set(slot);
    const g = this.store.load(slot);
    if (!g) return;
    this.encounters.cancelCast();
    this.encounters.cancelApproach();
    this.world.reset();
    this.closeMap();
    this.store.panel.set(null);
    this.store.game.set(seedVisits(g));
    this.activity.ensureOutbreak();
    // Left mid-fight: straight back into it.
    if (g.battle) {
      this.encounters.resume(g.battle);
    } else {
      this.phase.set('overworld');
      this.settleWipe();
      // left with moves still to decide: ask again
      if (g.learn?.length && this.phase() === 'overworld') this.startEvolutions([]);
      // left while a trainer was on the way: they are still looking
      this.lookOut();
    }
  }

  /** The unbeaten trainer who sees the player now, if any, sets off. */
  private lookOut(): void {
    const m = this.map();
    if (!m || this.phase() !== 'overworld' || !this.party().length) return;
    const seen = this.world.spotter(m);
    if (seen) this.encounters.spotted(seen);
  }

  exitToTitle(): void {
    this.encounters.cancelCast();
    this.encounters.cancelApproach();
    this.persist();
    this.closeMap();
    this.store.panel.set(null);
    this.phase.set('title');
    this.store.refreshSlots();
  }

  /** Wipe a slot (two-tap confirm lives in the title UI). */
  readonly deleteSlot = this.store.deleteSlot.bind(this.store);
  readonly persist = this.store.persist.bind(this.store);
  /** Take one of the presets (dropping an own design) and persist it. */
  setAppearance(key: string): void {
    const g = this.game();
    if (!g || ((g.appearance ?? 'boy') === key && !g.look)) return;
    const next = { ...g, appearance: key };
    delete next.look;
    this.store.commit(next);
  }
  /** Wear an own design, or with `undefined` go back to the preset. Persisted, live on the map. */
  setLook(look: TrainerLook | undefined): void {
    const g = this.game();
    if (!g || g.look === look) return;
    const next = { ...g, look };
    if (!look) delete next.look;
    this.store.commit(next);
  }

  // --- movement
  readonly face = this.world.face.bind(this.world);
  readonly canStep = this.world.canStep.bind(this.world);
  /** Commit a step in `dir`, then let encounters, villagers and trainers take their turn. */
  commitStep(dir: Direction): StepResult {
    if (this.approach()) return { moved: false, warped: false, grass: false };
    const m = this.map();
    const { walked, quiet, ...result } = this.world.move(dir);
    if (result.warped) {
      this.record(markVisited);
      // the call first: news of an outbreak waits until it is over
      this.answerCall();
      this.activity.arrive();
    }
    if (result.deeper) this.depths.deeper(this.runBound);
    if (!walked || !m) return result;
    const at = this.player()!;
    // Drawn before the roll, so a battle's checkpoint already holds the count.
    const walk = this.store.draw('walk');
    if (!quiet) this.encounters.rollStep(m, result.grass);
    if (walk) this.world.wander(m, { x: at.x, y: at.y }, () => walk.next());
    this.lookOut();
    return result;
  }

  /** Oak may call once the player stands outdoors again. */
  private answerCall(): void {
    const g = this.game();
    if (!g || !this.map()?.outdoor || this.phase() !== 'overworld' || this.approach()) return;
    const call = takeCall(g);
    if (!call) return;
    this.store.commit(call.save);
    this.runScript(call.script, 'prof');
  }

  /** Interact with whatever the player faces (NPC, sign, bush, water). */
  interact(): void {
    const g = this.game();
    const m = this.map();
    if (!g || !m || this.approach()) return;
    this.world.ensureNpcs(m);
    const faced = ahead(g.x, g.y, g.facing);
    // a board is a signboard without a text of its own
    if (m.board?.x === faced.x && m.board.y === faced.y) {
      this.activity.openBoard(m.id);
      return;
    }
    const it = interactionAt(g, m, this.npcPos());
    switch (it.kind) {
      case 'nurse':
        this.healAtCenter();
        // told once flying is worth something: the second town whose Center was used
        if (!this.tip('travel', this.centersUsed() >= 2, TRAVEL_TIP, 'nurse')) this.showToast('Your Pokémon are bursting with energy!');
        break;
      case 'shop':
        if (!this.tip('sell', g.doorReturn?.map === 'home-town', SELL_TIP, 'clerk')) this.phase.set('shop');
        break;
      case 'starter':
        this.phase.set(it.kind);
        break;
      case 'challenge':
        this.startTrainer(it.trainer, it.npc.sprite);
        break;
      // Beaten trainers offer a rematch at half reward (badge/epilogue only once).
      case 'rematch':
        this.pendingFight = { trainer: it.trainer, portrait: it.npc.sprite };
        this.runScript(
          hasLeagueRematch(g, it.trainer)
            ? leagueRematchScript(it.trainer.name, rewardOpen(g, it.trainer.flag, forageDay()))
            : rematchScript(it.trainer.name),
          it.npc.sprite,
        );
        break;
      case 'script':
        // a talking NPC with a team may offer the fight from its own script
        this.pendingFight = it.npc.trainer ? { trainer: it.npc.trainer, portrait: it.npc.sprite } : null;
        this.runScript(it.npc.script, it.npc.sprite);
        break;
      case 'mute':
        this.showToast(`${it.npc.id} has nothing to say.`);
        break;
      case 'sign': {
        const feature = /^depths:(exit|vein|spring)$/.exec(it.text)?.[1] as 'exit' | 'vein' | 'spring' | undefined;
        if (!feature) {
          this.showToast(it.text);
          break;
        }
        this.depths.touch(feature, faced.x, faced.y, this.runBound);
        break;
      }
      case 'field': {
        // A garden plot ahead or underfoot comes first.
        const plot = (x: number, y: number): boolean => !!m.plots?.some((p) => p.x === x && p.y === y);
        if (plot(it.x, it.y) || plot(g.x, g.y)) {
          this.activity.openGarden();
          break;
        }
        // A berry bush ahead — or underfoot (bushes sit on walkable grass)? Else cast the Old Rod into water.
        if (this.world.forageAt(it.x, it.y) || this.world.forageAt(g.x, g.y)) break;
        if (it.water) this.encounters.fish(m);
      }
    }
  }

  private centersUsed(): number {
    return Object.keys(this.game()?.flags ?? {}).filter((f) => f.startsWith('center:')).length;
  }

  /** A one-off hint, when its moment has come; false otherwise. */
  private tip(id: string, due: boolean, script: readonly ScriptNode[], portrait: string): boolean {
    const flag = `tip:${id}`;
    if (!due || this.hasFlag(flag)) return false;
    this.setFlag(flag);
    this.runScript(script, portrait);
    return true;
  }

  // --- battle
  readonly startEncounter = this.encounters.start.bind(this.encounters);
  /** The seeded generator for the next thrown ball. */
  readonly catchRng = this.encounters.catchRng.bind(this.encounters);
  readonly startTrainer = this.encounters.startTrainer.bind(this.encounters);
  readonly finishTrainer = this.encounters.finishTrainer.bind(this.encounters);
  readonly applyParty = this.team.applyParty.bind(this.team);
  readonly applyPartyWithBurial = this.team.applyPartyWithBurial.bind(this.team);
  readonly saveBattle = this.encounters.saveBattle.bind(this.encounters);
  readonly endBattle = this.encounters.end.bind(this.encounters);
  readonly suspendBattle = this.encounters.suspend.bind(this.encounters);
  readonly bumpCatchCombo = this.encounters.bumpCatchCombo.bind(this.encounters);
  readonly breakCatchCombo = this.encounters.breakCatchCombo.bind(this.encounters);

  // --- wipe, healing
  /** Rule 3: the whole party fell — the run is over and the save is erased. */
  nuzlockeGameOver(): void {
    this.battleSetup.set(null);
    this.store.endRun(this.fallenCount());
  }

  /** Bring a loaded save without a usable party back into a playable state. */
  settleWipe(): void {
    const g = this.game();
    if (!g) return;
    switch (wipeVerdict(g)) {
      case 'run-over':
        this.nuzlockeGameOver();
        break;
      case 'bury':
        this.applyPartyWithBurial(g.party);
        this.nuzlockeGameOver();
        break;
      case 'whiteout':
        this.whiteout();
        break;
      case 'refill':
        this.store.commit(refillFromBox(g));
        this.showToast('Your team was empty, so partners from the storage box joined you.', 4000);
        break;
      case 'choose-starter':
        this.store.commit(clearStarter(g));
        this.phase.set('starter');
        break;
      case 'none':
        break;
    }
  }

  /** Whole party fainted — heal for free and return to the last Center. */
  whiteout(): void {
    const g = this.game();
    if (!g) return;
    const run = g.depths?.run;
    this.store.commit(markVisited(whiteout(g)));
    this.battleSetup.set(null);
    this.phase.set('overworld');
    const kept = run ? salvage(run) : null;
    this.showToast(
      kept === null
        ? 'You scurried back to safety, all healed up.'
        : kept === 1 ? 'You scrambled out with 1 shard.' : `You scrambled out with ${kept} shards.`,
    );
  }

  healAtCenter(): void {
    this.team.healAtCenter();
    this.record(markCenter);
  }

  /** Store what a pure bookkeeping step adds to the save, if it adds anything. */
  private record(mark: (save: RpgSave) => RpgSave): void {
    const g = this.game();
    const next = g && mark(g);
    if (next && next !== g) this.store.commit(next);
  }

  // --- party
  partyCanFight(): boolean {
    return partyAlive(this.party());
  }

  readonly grantPokemon = this.team.grant.bind(this.team);
  readonly addCaught = this.team.addCaught.bind(this.team);
  readonly markSeen = this.team.markSeen.bind(this.team);
  readonly setLead = this.team.setLead.bind(this.team);
  readonly deposit = this.team.deposit.bind(this.team);
  readonly withdraw = this.team.withdraw.bind(this.team);
  readonly rename = this.team.rename.bind(this.team);

  // --- world
  readonly canForageAt = this.world.canForageAt.bind(this.world);
  readonly hasFlag = this.store.hasFlag.bind(this.store);
  readonly setFlag = this.store.setFlag.bind(this.store);
  readonly awardBadge = this.store.awardBadge.bind(this.store);
  readonly showToast = this.store.showToast.bind(this.store);

  // --- dialogue
  /** Run a dialogue/event script; pauses on `say`/`choice`, executes the rest. */
  runScript(nodes: readonly ScriptNode[], portrait?: string): void {
    this.talk.run(nodes, portrait, this.apply);
  }

  advance(): void {
    this.talk.advance(this.apply);
  }

  choose(index: number): void {
    this.talk.choose(index, this.apply);
  }

  private readonly apply = (effect: GameEffect): void => {
    switch (effect.kind) {
      case 'giveItem':
        this.addItem(effect.item, effect.qty);
        break;
      case 'setFlag':
        this.setFlag(effect.flag);
        break;
      case 'badge':
        this.awardBadge(effect.badge);
        break;
      case 'heal':
        this.healAtCenter();
        break;
      case 'starter':
        this.talk.stop();
        this.phase.set('starter');
        break;
      case 'openShop':
        this.dialogue.set(null);
        this.phase.set('shop');
        break;
      case 'rematch': {
        const pending = this.takeFight();
        if (pending) {
          this.talk.stop();
          this.startRematch(pending.trainer, pending.portrait);
        }
        break;
      }
      case 'startTrainer': {
        const pending = this.takeFight();
        if (pending) {
          this.talk.stop();
          this.startTrainer(pending.trainer, pending.portrait);
        }
        break;
      }
      case 'depths':
        this.depths.handle(effect.action, this.runBound);
        break;
    }
  };

  private takeFight(): { trainer: TrainerDef; portrait: string } | null {
    const pending = this.pendingFight;
    this.pendingFight = null;
    return pending;
  }

  private readonly runBound: RunScript = (nodes, portrait) => this.runScript(nodes, portrait);

  /** The small rematch before the title, the league's full teams after it. */
  private startRematch(trainer: TrainerDef, portrait: string): void {
    const g = this.game();
    const league = g && hasLeagueRematch(g, trainer) ? rematchSetup(g, trainer, forageDay(), portrait) : null;
    if (league) this.startEncounter(league);
    else this.startTrainer(rematchOf(trainer), portrait);
  }

  async chooseStarter(species: string): Promise<void> {
    if (this.hasFlag('starter') || this.choosingStarter) return;
    this.choosingStarter = true;
    const mon = await this.grantPokemon(species, 5, 'starter');
    this.choosingStarter = false;
    if (mon) {
      const g = this.game();
      if (g && (species === 'bulbasaur' || species === 'charmander' || species === 'squirtle')) this.store.commit({ ...g, starter: species });
      this.runScript([{ say: `${titleCase(species)} — excellent choice! Your adventure begins!`, speaker: 'Prof. Oak' }]);
    } else {
      this.phase.set('overworld');
    }
  }

  // --- evolution
  readonly evolutionFor = this.team.evolutionFor.bind(this.team);
  startEvolutions(list: EvoEntry[]): void {
    this.evolutions.set(list);
    this.phase.set('evolve');
  }

  readonly applyEvolution = this.team.applyEvolution.bind(this.team);
  readonly trustLines = this.team.trustLines.bind(this.team);
  /** Leave the evolution sequence and return to the overworld. */
  finishEvolutions(): void {
    this.evolutions.set([]);
    this.battleSetup.set(null);
    this.phase.set('overworld');
  }

  // --- menus, bag
  openMenu(): void {
    if (this.phase() === 'overworld' && !this.approach()) this.phase.set('menu');
  }

  closeMenu(): void {
    const phase = this.phase();
    if (phase !== 'menu' && phase !== 'shop' && phase !== 'panel') return;
    this.store.panel.set(null);
    this.phase.set('overworld');
  }

  readonly itemCount = this.team.itemCount.bind(this.team);
  readonly addItem = this.team.addItem.bind(this.team);
  readonly consumeItem = this.team.consumeItem.bind(this.team);
  readonly spend = this.team.spend.bind(this.team);
  /** Mart trade in one write; false when it can't be done. */
  buyItems(id: ItemId, qty: number, discount: number): boolean {
    return this.trade((g) => buyItems(g, id, qty, discount));
  }
  sellItems(id: ItemId, qty: number): boolean {
    return this.trade((g) => sellItems(g, id, qty));
  }
  private trade(deal: (save: RpgSave) => RpgSave | null): boolean {
    const g = this.game();
    const next = g && deal(g);
    if (next) this.store.commit(next);
    return !!next;
  }
  readonly useFieldItem = this.team.useFieldItem.bind(this.team);
  readonly takeHeld = this.team.takeHeld.bind(this.team);
}
