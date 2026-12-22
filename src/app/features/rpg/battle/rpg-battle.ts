import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RpgService, type EvoEntry } from '../rpg.service';
import { HeavyAssetPolicy } from '../../../core/update/heavy-assets';
import { restoreSide, snapshotSide, writeBackSides } from '../../../game/rpg/battle-checkpoint';
import { BattleService } from '../../battle/battle.service';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { CryService } from '../../../core/audio/cry.service';
import {
  TeamBattle,
  abilityName,
  type Battler,
  type BattleMove,
  type SideIndex,
  type TeamAction,
} from '../../../game/engine';
import { TypeBadgeComponent } from '../../../core/ui/type-badge/type-badge';
import { StatusBadgeComponent } from '../../../core/ui/status-badge/status-badge';
import { MoveButtonComponent } from '../../../core/ui/move-button/move-button';
import { BattleFxComponent } from '../../battle/pixi/battle-fx';
import { BattlePresenterBase, sleep, type PresenterTimes } from '../../battle/battle-presenter';
import { animatedSprite, officialArtwork } from '../../../core/api/pokeapi-endpoints';
import { titleCase } from '../../../core/ui/format';
import { applyXp, shareXp, xpYield } from '../../../game/rpg/xp';
import { firstAlive, makePartyMon } from '../../../game/rpg/party';
import { attemptCatch, type RpgBallId } from '../../../game/rpg/catch';
import { comboXpMultiplier } from '../../../game/rpg/combo';
import { catchBonus, xpBonus } from '../../../game/rpg/boons';
import { ITEMS, curesStatus, isBall } from '../../../game/rpg/items-catalog';
import { battleScene } from '../../../game/rpg/battle-scene';
import { timeBand } from '../../../game/rpg/time';
import type { ItemId, PartyMon } from '../../../game/rpg/rpg-types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INPUT_HUB, type InputPress } from '../overworld/input-hub';
import { tr, trNum, type I18nText } from '../../../core/i18n/i18n-params';
import { SpeciesNamePipe, SpeciesNamesService } from '../../../core/api/species-names';

interface MoveSlot { readonly move: BattleMove; readonly pp: number; readonly maxPp: number | null; }
interface BagSlot { readonly id: ItemId; readonly name: string; readonly count: number; readonly ball: boolean; }
type Menu = 'main' | 'fight' | 'pokemon' | 'bag' | 'done';

/** A party member's name inside a sentence: the nickname as typed, else the translatable species. */
const monLabel = (m: { readonly nickname?: string; readonly species: string }): string | I18nText =>
  m.nickname ? titleCase(m.nickname) : tr(titleCase(m.species));

const fellLine = (f: { readonly nickname?: string; readonly species: string; readonly level: number }): I18nText =>
  tr('💀 {0} (Lv{1}) fell in battle… gone forever.', [monLabel(f), f.level]);

const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function addedLine(where: 'party' | 'box', shiny: boolean, name: I18nText): I18nText {
  if (where === 'party') {
    return shiny ? tr('✨ Shiny {0} was added to your team!', [name]) : tr('{0} was added to your team!', [name]);
  }
  return shiny
    ? tr('✨ Shiny {0} was added to your storage box!', [name])
    : tr('{0} was added to your storage box!', [name]);
}

/**
 * Classic RPG wild battle on the party-aware {@link TeamBattle} engine. Adds the
 * retro command menu (Fight / Pokémon / Run), distributes XP & level-ups, writes
 * HP back to the persisted party, and handles whiteouts. Catch/Bag arrive in P3.
 */
@Component({
  selector: 'pv-rpg-battle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, TypeBadgeComponent, StatusBadgeComponent, MoveButtonComponent, BattleFxComponent],
  templateUrl: './rpg-battle.html',
  styleUrl: './rpg-battle.scss',
})
export class RpgBattleComponent extends BattlePresenterBase {
  protected readonly svc = inject(RpgService);
  private readonly battleSvc = inject(BattleService);
  private readonly api = inject(PokeApiClient);
  private readonly cry = inject(CryService);
  private readonly assets = inject(HeavyAssetPolicy);
  private readonly names = inject(SpeciesNamesService);
  protected readonly abilityName = abilityName;

  protected readonly loading = signal(true);
  protected readonly menu = signal<Menu>('main');
  protected readonly done = signal(false);
  /** The result is fully booked (XP, level-ups, evolutions): Continue may appear. */
  protected readonly ready = signal(false);
  /** Which sides' active Pokémon has fainted and not been replaced (sprite stays gone). */
  protected readonly down = signal<readonly [boolean, boolean]>([false, false]);
  protected readonly forcedSwitch = signal(false);

  protected readonly foeLevel = signal(1);
  /** Stored untranslated, so a language switch re-renders them. */
  protected readonly resultLines = signal<I18nText[]>([]);
  protected readonly playerWon = signal(false);

  /** Classic RPG pacing — a touch snappier than the arena match. */
  protected override readonly times: PresenterTimes = {
    switch: 420, move: 460, miss: 360, damage: 440, heal: 300, note: 280, stage: 280, faint: 640, end: 0,
  };

  private readonly version = signal(0);
  private tb: TeamBattle | null = null;
  private foeCatchRate = 120;
  private xpReward = 0;
  private trainerReward = 0;
  private trainerFlag: string | undefined;
  private trainerDefeat = '';
  private trainerBadge: string | undefined;
  private trainerEnding: string | undefined;
  private started = false;
  private pendingEvos: EvoEntry[] = [];
  /** Wild battles allow catching/running; trainer battles won't. */
  protected readonly isWild = signal(true);
  protected readonly trainerName = signal<string | null>(null);
  /** Faceset URL for the cinematic VS banner at trainer-battle start. */
  protected readonly vsFace = signal<string | null>(null);
  protected readonly vsShown = signal(false);
  private vsTimer: ReturnType<typeof setTimeout> | null = null;
  /** Picking a fainted member to revive (Bag → Revive → Pokémon list). */
  protected readonly reviveMode = signal(false);
  private pendingRevive: ItemId | null = null;
  /** Party indices that actually saw the field (earn full XP; bench needs EXP Share). */
  private readonly participants = new Set<number>();

  protected readonly fx = viewChild(BattleFxComponent);
  /** Biome/time backdrop token for the battle field (meadow/cave/water/…, + night). */
  protected readonly scene = computed(() => battleScene(this.svc.map(), timeBand(), !!this.svc.battleSetup()?.fishing));
  protected readonly foeAnim = computed(() =>
    this.fieldSprite(this.foeActive(), !!this.svc.battleSetup()?.shiny),
  );
  protected readonly playerAnim = computed(() => {
    this.version();
    const lead = this.tb?.state.active[0] ?? 0;
    return this.fieldSprite(this.playerActive(), !!this.svc.party()[lead]?.shiny);
  });

  /** The animated GIF, or the battler's still sprite where heavy assets are off. */
  private fieldSprite(b: Battler | null, shiny: boolean): string {
    if (!b) return '';
    return this.assets.animatedSprites() ? animatedSprite(b.id, shiny) : (b.sprite ?? '');
  }

  /** Every move is out of PP (or barred): only Struggle is left. */
  protected readonly struggling = computed(() => {
    this.version();
    return this.tb?.mustStruggle(0) ?? false;
  });

  protected readonly playerAbility = computed(() => abilityName(this.playerActive()?.ability));

  protected readonly moveSlots = computed<MoveSlot[]>(() => {
    this.version();
    const side = this.tb?.active(0);
    if (!side) return [];
    return side.battler.moves.map((move, i) => ({
      move,
      pp: Number.isFinite(side.pp[i]) ? side.pp[i]! : Infinity,
      maxPp: move.pp ?? null,
    }));
  });
  protected readonly bagSlots = computed<BagSlot[]>(() => {
    const bag = this.svc.bag();
    return (Object.keys(bag) as ItemId[])
      .filter((id) => (bag[id] ?? 0) > 0 && ITEMS[id]?.usableInBattle)
      .map((id) => ({ id, name: ITEMS[id].name, count: bag[id] ?? 0, ball: isBall(id) }));
  });

  protected readonly switchList = computed(() => {
    this.version();
    const tb = this.tb;
    if (!tb) return [];
    return tb.state.parties[0].map((s, i) => ({
      name: this.names.name(s.battler.name),
      hp: s.currentHp,
      maxHp: s.maxHp,
      active: i === tb.state.active[0],
      fainted: s.currentHp <= 0,
      index: i,
    }));
  });

  /** The command area on screen (commands, moves, bag, party or result). */
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('logLines');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    super();
    inject(DestroyRef).onDestroy(inject(INPUT_HUB).push({ level: 'battle', press: (p) => this.onPress(p) }));
    effect(() => {
      const setup = this.svc.battleSetup();
      if (this.started || !setup) return;
      this.started = true;
      void this.begin();
    });
    // Classic cursor behaviour: the first choice of whatever menu is up takes focus
    // (FIGHT on the command menu), so keyboard and AT users never fall out of the battle.
    effect(() => {
      const panel = this.panel()?.nativeElement;
      this.reviveMode();
      this.forcedSwitch();
      this.ready();
      if (!panel || this.loading() || this.busy()) return;
      queueMicrotask(() => {
        const at = document.activeElement;
        if (at && at !== document.body && !this.host.contains(at)) return;
        panel.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
      });
    });
    // Keep the battle log pinned to the newest line.
    effect(() => {
      this.log();
      const el = this.logEl()?.nativeElement;
      if (el) queueMicrotask(() => (el.scrollTop = el.scrollHeight));
    });
  }

  /* --------------------------------------------------- presenter hooks */

  /** Track participants for XP and play the incomer's cry. */
  protected override onSwitched(side: SideIndex): void {
    if (side === 0) this.participants.add(this.tb!.state.active[0]);
    this.setDown(side, false);
    this.cry.play(this.tb!.active(side).battler.id, 0.3);
  }

  protected override onFainted(side: SideIndex): void {
    this.setDown(side, true);
    this.cry.play(this.tb!.active(side).battler.id, 0.25);
  }

  private setDown(side: SideIndex, value: boolean): void {
    this.down.update((d) => (side === 0 ? [value, d[1]] : [d[0], value]));
  }

  /** A brief hit-stop right on impact keeps hits feeling weighty. */
  protected override async onImpact(): Promise<void> {
    if (!REDUCED) await sleep(70);
  }

  protected syncSide(side: SideIndex): void {
    const s = this.tb?.active(side);
    if (!s) return;
    if (side === 0) {
      this.playerActive.set(s.battler);
      this.pMax.set(s.maxHp);
      this.pHp.set(s.currentHp);
      this.pStatus.set(s.status);
    } else {
      this.foeActive.set(s.battler);
      this.fMax.set(s.maxHp);
      this.fHp.set(s.currentHp);
      this.fStatus.set(s.status);
    }
    this.version.update((v) => v + 1);
  }

  /** Escape / X goes back a menu; number keys pick a move. */
  private onPress({ action, key, repeat }: InputPress): boolean {
    if (this.done() || this.busy() || this.loading()) return false;
    const menu = this.menu();
    if (action === 'cancel' && menu !== 'main') {
      this.backToMain();
      return true;
    }
    if (menu !== 'fight') return false;
    const n = Number(key);
    const usable = this.struggling() ? n === 1 : (this.moveSlots()[n - 1]?.pp ?? 0) > 0;
    if (!usable) return false;
    if (!repeat) void this.useMove(n - 1);
    return true;
  }

  /* ------------------------------------------------------------- setup */

  /** Flash the trainer's faceset as a VS banner while they walk on stage. */
  private showVsBanner(portrait?: string): void {
    const known = new Set(['boy', 'girl', 'prof', 'nurse', 'clerk', 'leader', 'oldman']);
    if (!portrait || !known.has(portrait)) return;
    this.vsFace.set(`rpg/facesets/nj-face-${portrait}.png`);
    this.vsShown.set(true);
    if (this.vsTimer) clearTimeout(this.vsTimer);
    this.vsTimer = setTimeout(() => this.vsShown.set(false), 2400);
  }

  private async begin(): Promise<void> {
    const setup = this.svc.battleSetup();
    const party = this.svc.party();
    const saved = this.svc.game()?.battle;
    // No checkpoint means this fight was already settled (left on the result screen).
    if (!setup || !party.length || !saved) {
      this.svc.endBattle();
      this.svc.settleWipe();
      return;
    }
    const resumed = saved.foe.length > 0;
    try {
      const isTrainer = setup.kind === 'trainer';
      this.isWild.set(!isTrainer);

      let foeTeam: Battler[];
      if (isTrainer && setup.team?.length) {
        foeTeam = await Promise.all(setup.team.map((t) => this.battleSvc.buildBattler(t.species, t.level, { levelMoves: true })));
        this.trainerName.set(setup.trainerName ?? 'Trainer');
        this.showVsBanner(setup.portrait);
        this.trainerReward = setup.reward ?? 0;
        this.trainerFlag = setup.winFlag;
        this.trainerDefeat = setup.defeatText ?? '';
        this.trainerBadge = setup.badge;
        this.trainerEnding = setup.ending;
        this.xpReward = setup.team.reduce((s, t) => s + xpYield(64, t.level), 0);
        this.foeLevel.set(setup.team[0]!.level);
      } else {
        const dto = await this.api.pokemon(setup.foeSpecies);
        this.foeCatchRate = setup.foeCatchRate;
        let foe = await this.battleSvc.buildBattlerFromDto(dto, setup.foeLevel, { levelMoves: true });
        if (setup.shiny) foe = { ...foe, sprite: officialArtwork(dto.id, true) };
        foeTeam = [foe];
        this.xpReward = xpYield(dto.base_experience ?? 64, setup.foeLevel);
        this.foeLevel.set(setup.foeLevel);
      }
      // Hard Training (Knuckle Badge) + an active same-species catch combo pay bonus XP.
      const combo = this.svc.game()?.combo;
      const comboMult = !isTrainer && combo && setup.foeSpecies === combo.species ? comboXpMultiplier(combo.count) : 1;
      this.xpReward = Math.round(this.xpReward * xpBonus(this.svc.badges()) * comboMult);

      foeTeam.forEach((f) => this.svc.markSeen(f.id));

      const playerBattlers = await Promise.all(party.map(async (m) => {
        const b = await this.battleSvc.buildBattler(m.species, m.level, { levelMoves: true });
        const own = m.shiny ? { ...b, sprite: officialArtwork(b.id, true) } : b;
        return m.heldItem ? { ...own, item: m.heldItem } : own;
      }));
      if (this.isDisposed) return;
      const startHpA = party.map((m) => m.currentHp);

      this.tb = new TeamBattle(playerBattlers, foeTeam, `rpg-${Date.now()}`, {
        aiTier: isTrainer ? 'strong' : 'basic',
        startHpA,
        startStatusA: party.map((m) => m.status),
        ...(resumed
          ? { startHpB: saved.foe.map((s) => s.hp), startStatusB: saved.foe.map((s) => s.status) }
          : {}),
      });
      this.participants.clear();
      if (resumed) {
        const state = this.tb.state;
        state.parties[0].forEach((s, i) => restoreSide(s, saved.mine[i]));
        state.parties[1].forEach((s, i) => restoreSide(s, saved.foe[i]));
        if (state.parties[0][saved.active]) state.active[0] = saved.active;
        if (state.parties[1][saved.foeActive]) state.active[1] = saved.foeActive;
        saved.participants.forEach((i) => this.participants.add(i));
        this.down.set([this.tb.active(0).currentHp <= 0, this.tb.active(1).currentHp <= 0]);
      } else {
        // Lead with the first non-fainted party member.
        const lead = firstAlive(party);
        if (lead > 0) this.tb.forceSwitch(0, lead);
      }
      this.participants.add(this.tb.state.active[0]);

      this.loading.set(false);
      this.syncAll();
      this.pulseEnter(0);
      this.pulseEnter(1);
      this.cry.play(this.tb.active(1).battler.id, 0.4);
      if (isTrainer) this.append(`${this.trainerName()} wants to battle!`, 'switch');
      else if (setup.fishing) this.append(`The hooked ${titleCase(this.tb.active(1).battler.name)} attacks!`);
      else this.append(`A wild ${titleCase(this.tb.active(1).battler.name)} appeared!`);
      if (setup.shiny && !isTrainer) this.append('✨ It sparkles — a shiny!', 'win');
      this.append(`Go, ${titleCase(this.tb.active(0).battler.name)}!`);
    } catch {
      if (this.isDisposed) return;
      if (resumed) {
        this.svc.showToast('The battle could not be restored. Try again once you are online.', 5000);
        this.svc.suspendBattle();
      } else {
        this.svc.showToast('The wild Pokémon fled before the battle began.');
        this.svc.endBattle();
      }
      return;
    }
    if (!resumed) return;
    const tb = this.tb!;
    if (saved.foeTurnOwed && tb.survivors(0) > 0 && tb.survivors(1) > 0) {
      this.busy.set(true);
      await this.passTurn();
    } else {
      await this.afterResolve();
    }
  }

  /** Save the fight as it stands, before any of it is animated. */
  private checkpoint(foeTurnOwed = false): void {
    const tb = this.tb;
    const setup = this.svc.battleSetup();
    if (!tb || !setup) return;
    const [mine, foe] = tb.state.parties;
    this.participants.add(tb.state.active[0]);
    this.svc.saveBattle(writeBackSides(this.svc.party(), mine), {
      setup,
      catchAllowed: this.svc.nuzCatchAllowed(),
      active: tb.state.active[0],
      foeActive: tb.state.active[1],
      participants: [...this.participants],
      mine: mine.map(snapshotSide),
      foe: foe.map(snapshotSide),
      ...(foeTurnOwed ? { foeTurnOwed } : {}),
    });
  }

  /* ------------------------------------------------------------- actions */

  protected openFight(): void { this.menu.set('fight'); }
  protected openPokemon(): void { this.menu.set('pokemon'); }
  protected openBag(): void { this.menu.set('bag'); }
  protected backToMain(): void {
    if (this.reviveMode()) {
      this.reviveMode.set(false);
      this.pendingRevive = null;
    }
    if (!this.forcedSwitch()) this.menu.set('main');
  }

  /** Use a bag item in battle: a ball attempts a catch, others heal/cure the active. */
  protected async useBagItem(id: ItemId): Promise<void> {
    if (this.busy() || this.done()) return;
    if (isBall(id)) {
      await this.throwBall(id as RpgBallId);
      return;
    }
    const tb = this.tb;
    const def = ITEMS[id];
    if (!tb) return;
    const me = tb.active(0);
    if (def.revive) {
      if (!tb.state.parties[0].some((s) => s.currentHp <= 0)) {
        this.svc.showToast('No fainted Pokémon to revive.');
        return;
      }
      this.pendingRevive = id;
      this.reviveMode.set(true);
      this.menu.set('pokemon');
      return;
    }
    if (def.heal !== undefined) {
      if (me.currentHp >= me.maxHp) { this.svc.showToast('HP is already full.'); return; }
      me.currentHp = Math.min(me.maxHp, me.currentHp + (def.heal === Infinity ? me.maxHp : def.heal));
    } else if (def.cure) {
      if (!curesStatus(def.cure, me.status)) {
        this.svc.showToast('It would have no effect.');
        return;
      }
      me.status = 'none';
      me.toxicCounter = 0;
    } else {
      this.svc.showToast('You cannot use that now.');
      return;
    }
    this.svc.consumeItem(id);
    this.checkpoint(true);
    this.menu.set('main');
    this.busy.set(true);
    this.append(`You used a ${def.name}.`);
    this.syncAll();
    await this.wait(420);
    await this.passTurn();
  }

  private async throwBall(ball: RpgBallId): Promise<void> {
    const tb = this.tb;
    if (!tb) return;
    if (!this.isWild()) {
      this.svc.showToast("You can't catch another Trainer's Pokémon!");
      return;
    }
    if (this.svc.nuzlocke() && !this.svc.nuzCatchAllowed()) {
      this.append("Nuzlocke: this route's only catch chance is already spent!", 'faint');
      this.menu.set('main');
      return;
    }
    if (!this.svc.consumeItem(ball)) return;
    // the saved stream: reloading and throwing again gives the same result
    const rng = this.svc.catchRng();
    if (!rng) return;
    this.menu.set('main');
    this.busy.set(true);
    const foe = tb.active(1);
    this.append(`You threw a ${ITEMS[ball].name}!`);
    const hpPct = foe.currentHp / foe.maxHp;
    // Keen Throw (Hive Badge) nudges every ball's odds.
    const rate = Math.min(255, this.foeCatchRate * catchBonus(this.svc.badges()));
    const caught = attemptCatch(rate, hpPct, foe.status, ball, rng);
    if (!caught) this.checkpoint(true);
    for (let i = 0; i < 3; i++) {
      this.append('…');
      await this.wait(430);
    }
    if (caught) {
      this.append(`Gotcha! ${titleCase(foe.battler.name)} was caught!`, 'win');
      this.sound('catch');
      this.buzz('success');
      await this.wait(500);
      await this.finalizeCaught();
    } else {
      this.append(`Oh no! ${titleCase(foe.battler.name)} broke free!`);
      await this.wait(300);
      await this.passTurn();
    }
  }

  private async passTurn(): Promise<void> {
    const tb = this.tb;
    if (!tb || this.isDisposed) return;
    const events = tb.takeTurn({ type: 'pass' }, tb.chooseAction(1));
    this.checkpoint();
    await this.playEvents(events);
    this.syncAll();
    await this.afterResolve();
  }

  protected async useMove(index: number): Promise<void> {
    if (this.busy() || this.done()) return;
    this.menu.set('main');
    await this.resolveTurn({ type: 'move', index });
  }

  protected async chooseSwitch(index: number): Promise<void> {
    const tb = this.tb;
    if (!tb || this.busy() || this.done()) return;
    if (this.reviveMode()) {
      await this.reviveTarget(index);
      return;
    }
    if (index === tb.state.active[0] || tb.state.parties[0]![index]!.currentHp <= 0) return;
    if (this.forcedSwitch()) {
      this.forcedSwitch.set(false);
      this.busy.set(true);
      const events = tb.forceSwitch(0, index);
      this.checkpoint();
      await this.playEvents(events);
      this.syncAll();
      this.menu.set('main');
      // Entry hazards can KO the newcomer (and end the battle) — let the normal flow handle it.
      await this.afterResolve();
      return;
    }
    this.menu.set('main');
    await this.resolveTurn({ type: 'switch', to: index });
  }

  protected run(): void {
    if (this.busy() || this.done()) return;
    this.append('Got away safely!');
    void this.finalize(false, true);
  }

  /** Revive a fainted bench member mid-battle; costs the turn like other items. */
  private async reviveTarget(index: number): Promise<void> {
    const tb = this.tb;
    const def = this.pendingRevive ? ITEMS[this.pendingRevive] : null;
    const side = tb?.state.parties[0][index];
    if (!tb || !side || !def?.revive || side.currentHp > 0) return;
    if (!this.svc.consumeItem(this.pendingRevive!)) return;
    this.reviveMode.set(false);
    this.pendingRevive = null;
    this.menu.set('main');
    this.busy.set(true);
    side.currentHp = Math.max(1, Math.floor(side.maxHp * def.revive));
    side.status = 'none';
    side.toxicCounter = 0;
    this.checkpoint(true);
    this.append(`${titleCase(side.battler.name)} was revived!`, 'switch');
    this.syncAll();
    await this.wait(420);
    await this.passTurn();
  }

  /* ------------------------------------------------------------- engine */

  private async resolveTurn(action: TeamAction): Promise<void> {
    const tb = this.tb;
    if (!tb) return;
    this.busy.set(true);
    const events = tb.takeTurn(action, tb.chooseAction(1));
    this.checkpoint();
    await this.playEvents(events);
    this.syncAll();
    await this.afterResolve();
  }

  /** Shared post-turn handling: end, foe forced-switch, or player forced-switch. */
  private async afterResolve(): Promise<void> {
    const tb = this.tb;
    // Left mid-turn: the checkpoint has it all, the battle resumes on return.
    if (!tb || this.isDisposed) return;
    // A restored battle may already be decided without the engine knowing it.
    if (tb.state.finished || tb.survivors(0) === 0 || tb.survivors(1) === 0) {
      await this.finalize(tb.state.finished ? tb.state.winner === 0 : tb.survivors(0) > 0, false);
      return;
    }
    if (tb.mustSwitch(1)) {
      await this.wait(350);
      if (this.isDisposed) return;
      const events = tb.autoForceSwitch(1);
      this.checkpoint();
      await this.playEvents(events);
      this.syncAll();
      if (tb.state.finished) {
        await this.finalize(tb.state.winner === 0, false);
        return;
      }
    }
    if (tb.mustSwitch(0)) {
      this.forcedSwitch.set(true);
      this.menu.set('pokemon');
      this.append('Choose your next Pokémon!');
      this.busy.set(false);
      return;
    }
    this.busy.set(false);
  }

  /* ------------------------------------------------------------- finish */

  private async finalize(won: boolean, ran: boolean): Promise<void> {
    const tb = this.tb;
    this.done.set(true);
    this.menu.set('done');
    this.busy.set(false);
    this.playerWon.set(won);
    // A wild battle that ends without a catch snaps the catch combo.
    if (this.isWild()) this.svc.breakCatchCombo();

    const party = this.svc.party();
    if (!tb || !party.length) {
      this.svc.endBattle();
      return;
    }

    const fought = writeBackSides(party, tb.state.parties[0]);
    const hasShare = (this.svc.bag()['exp-share'] ?? 0) > 0;
    const lines: I18nText[] = [];
    const updated: PartyMon[] = [];

    for (let i = 0; i < party.length; i++) {
      // Status sticks after battle (burn/poison/…); fainting clears it.
      const mon = { ...fought[i]! };

      // XP on a win: participants earn the full yield, the bench needs an EXP Share.
      const gain = won && mon.currentHp > 0 ? shareXp(this.xpReward, this.participants.has(i), hasShare) : 0;
      if (gain > 0) {
        const r = applyXp(mon.xp, mon.level, gain);
        lines.push(
          this.participants.has(i)
            ? tr('{0} gained {1} XP!', [monLabel(mon), gain])
            : tr('{0} gained {1} XP! (EXP Share)', [monLabel(mon), gain]),
        );
        mon.xp = r.xp;
        if (r.leveledTo.length) {
          mon.level = r.level;
          lines.push(tr('{0} grew to Lv{1}!', [monLabel(mon), r.level]));
          this.sound('levelup');
          this.buzz('success');
          // Recompute max HP at the new level and carry the gain into current HP.
          try {
            const rebuilt = await this.battleSvc.buildBattler(mon.species, mon.level);
            const newMax = rebuilt.stats.hp;
            mon.currentHp = Math.min(newMax, mon.currentHp + Math.max(0, newMax - mon.maxHp));
            mon.maxHp = newMax;
          } catch {
            /* keep old maxHp on failure */
          }
          // Left while loading: nothing is booked yet, the checkpoint settles it on return.
          if (this.isDisposed) return;
        }
      }
      updated.push(mon);
    }

    // Nuzlocke permadeath: the fainted leave the party for the memorial.
    const burial = this.svc.applyPartyWithBurial(updated);
    for (const f of burial.lost) {
      lines.push(fellLine(f));
    }

    // Trainer payout + win flag (+ badge).
    if (won && !this.isWild()) {
      if (this.trainerDefeat) lines.unshift(tr(`${this.trainerName()}: ${this.trainerDefeat}`));
      if (this.trainerReward) lines.push(tr('You got {0} ₽ for winning!', [trNum(this.trainerReward)]));
      if (this.trainerBadge) lines.push(tr('🏅 You earned the {0}!', [tr(this.trainerBadge)]));
      if (this.trainerEnding) lines.push(tr(this.trainerEnding));
      this.svc.finishTrainer(this.trainerReward, this.trainerFlag, this.trainerBadge);
    }
    this.resultLines.set(ran ? [] : lines);

    // Queue level-up evolutions for any member that gained a level.
    this.pendingEvos = [];
    if (won) {
      for (let i = 0; i < updated.length; i++) {
        if (updated[i]!.level > party[i]!.level) {
          const step = await this.svc.evolutionFor(updated[i]!.species, updated[i]!.level);
          if (step) this.pendingEvos.push({ uid: updated[i]!.uid, from: updated[i]!.species, fromId: party[i]!.dexId, to: step.to, toId: step.toId, level: updated[i]!.level });
        }
      }
    }

    // Decided by who is left, not by who won: a double knock-out empties both sides.
    if (!burial.survivors.some((m) => m.currentHp > 0)) {
      if (this.svc.nuzlocke()) {
        // Rule 3: no survivors — the run and its save end here.
        this.append('Your whole party has fallen. The run ends here…', 'faint');
        await this.wait(1400);
        this.svc.nuzlockeGameOver();
        return;
      }
      // Whiteout: short beat, then heal + respawn.
      this.append('You are out of usable Pokémon…', 'faint');
      await this.wait(900);
      this.svc.whiteout();
      return;
    }
    this.ready.set(true);
  }

  /** Caught the wild Pokémon: write back party HP, add the catch, show the result. */
  private async finalizeCaught(): Promise<void> {
    const tb = this.tb;
    this.done.set(true);
    this.menu.set('done');
    this.busy.set(false);
    this.playerWon.set(true);
    if (!tb) return;
    const foe = tb.active(1);
    const updated = writeBackSides(this.svc.party(), tb.state.parties[0]);
    const burial = this.svc.applyPartyWithBurial(updated);

    const mon = makePartyMon(foe.battler.name, foe.battler.id, this.foeLevel(), foe.maxHp);
    mon.currentHp = foe.currentHp;
    mon.status = foe.status;
    if (this.svc.battleSetup()?.shiny) mon.shiny = true;
    const where = this.svc.addCaught(mon);
    this.svc.bumpCatchCombo(this.svc.battleSetup()?.foeSpecies ?? foe.battler.name);
    this.resultLines.set([
      addedLine(where, !!mon.shiny, tr(titleCase(foe.battler.name))),
      ...burial.lost.map(fellLine),
    ]);
    this.ready.set(true);
  }

  /** Leave the result overlay → play any evolutions, else return to the overworld. */
  protected close(): void {
    if (this.pendingEvos.length) this.svc.startEvolutions(this.pendingEvos);
    else this.svc.endBattle();
  }

  /* ------------------------------------------------------------- sync */

  private syncAll(): void {
    const tb = this.tb;
    if (!tb) return;
    const me = tb.active(0);
    const foe = tb.active(1);
    this.playerActive.set(me.battler);
    this.foeActive.set(foe.battler);
    this.pMax.set(me.maxHp);
    this.fMax.set(foe.maxHp);
    this.pHp.set(me.currentHp);
    this.fHp.set(foe.currentHp);
    this.pStatus.set(me.status);
    this.fStatus.set(foe.status);
    this.version.update((v) => v + 1);
  }
}
