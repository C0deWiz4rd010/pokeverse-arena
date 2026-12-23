import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { SfxService } from '../../../core/audio/sfx.service';
import { I18nService, tr } from '../../../core/i18n/i18n.service';
import { titleCase } from '../../../core/ui/format';
import type { SeededRng } from '../../../core/utils/rng';
import { openCheckpoint, trainerSetup, withoutBattle } from '../../../game/rpg/battle-outcome';
import { bumpCombo, comboLabel } from '../../../game/rpg/combo';
import { guardianWon } from '../../../game/rpg/depths/run';
import type { BattleCheckpoint, BattleSetup, MapDef, PartyMon, TrainerDef } from '../../../game/rpg/rpg-types';
import type { NpcRuntime } from '../../../game/rpg/npc-walk';
import { encounterZone, fishingZone, rollWild, type trainerInSight } from '../../../game/rpg/step';
import { forageDay } from '../../../game/rpg/forage';
import { ITEMS } from '../../../game/rpg/items-catalog';
import { recordRematchWin } from '../../../game/rpg/rematch';
import { timeBand } from '../../../game/rpg/time';
import { ensureOutbreak, outbreakOn } from '../../../game/rpg/outbreak';
import { nightSeenFlag } from '../../../game/rpg/travel';
import { RpgStore } from './rpg-store';
import { WorldService } from './world.service';

/** A cinematic transition style played as a battle begins. */
export type EncounterFx = 'flash' | 'spiral' | 'split' | 'alert';

/** A trainer who has seen the player and is on the way over. */
export interface Approach {
  readonly npcId: string;
  /** How long the "!" stands over their head before they set off. */
  readonly alertMs: number;
}

/** Timing of a spotted trainer: the bubble, one step, the breath before the battle (ms). */
export const APPROACH = { alert: 650, step: 190, pause: 220, reducedAlert: 250 } as const;

const reducedMotion = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Everything that leads into and out of a battle: wild rolls, fishing, trainers, combos. */
@Injectable({ providedIn: 'root' })
export class EncounterService {
  private readonly store = inject(RpgStore);
  private readonly sfx = inject(SfxService);
  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly world = inject(WorldService);

  /** The active battle's setup (null outside battle). */
  readonly battleSetup = signal<BattleSetup | null>(null);
  /** A cinematic transition overlay played as a battle begins (null when idle). */
  readonly encounterFx = signal<EncounterFx | null>(null);
  /** Whether the *current* wild battle may throw balls (Nuzlocke rule 1). */
  readonly nuzCatchAllowed = signal(true);
  private fxTimer: ReturnType<typeof setTimeout> | null = null;
  private fishTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Set while a spotted trainer comes over; the player stands still meanwhile. Nothing of it is
   * saved: a reload finds the unbeaten trainer still looking and starts over.
   */
  readonly approach = signal<Approach | null>(null);
  private approachTimer: ReturnType<typeof setTimeout> | null = null;
  private approachHome: NpcRuntime | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancelApproach());
  }

  /** HUD label for the running chain, e.g. "7× pidgey" (null when hidden). */
  readonly comboHud = computed(() => {
    const combo = this.store.game()?.combo;
    const german = combo && this.i18n.isGerman();
    return comboLabel(german ? { ...combo, species: this.names.name(combo.species) } : combo);
  });

  /**
   * Kick off a battle behind a cinematic transition overlay. The battle phase
   * mounts immediately (freezing movement) while the flash/wipe plays on top and
   * auto-clears once the battle scene has faded in behind it.
   */
  start(setup: BattleSetup): void {
    const g = this.store.game();
    if (g) {
      const opened = openCheckpoint(g, setup);
      this.nuzCatchAllowed.set(opened.catchAllowed);
      this.store.commit(opened.save);
    } else {
      this.nuzCatchAllowed.set(true);
    }
    this.battleSetup.set(setup);
    const styles: EncounterFx[] = setup.kind === 'trainer' ? ['alert'] : ['flash', 'spiral', 'split'];
    this.encounterFx.set(styles[Math.floor(Math.random() * styles.length)]!);
    this.store.phase.set('battle');
    this.sfx.play('encounter');
    if (this.fxTimer) clearTimeout(this.fxTimer);
    this.fxTimer = setTimeout(() => this.encounterFx.set(null), 950);
  }

  /** Back into a battle that was left mid-fight. */
  resume(checkpoint: BattleCheckpoint): void {
    this.battleSetup.set(checkpoint.setup);
    this.nuzCatchAllowed.set(checkpoint.catchAllowed);
    this.store.phase.set('battle');
  }

  /** Roll the step just taken; a hit starts the battle. */
  rollStep(map: MapDef, grass: boolean): void {
    let g = this.store.game();
    if (!g) return;
    const day = forageDay();
    const swarmed = ensureOutbreak(g, day);
    if (swarmed !== g) this.store.commit((g = swarmed));
    const zone = encounterZone(map, g, grass);
    if (!zone) return;
    const rng = this.store.draw('encounter');
    // the clock is the only thing from outside; the roll itself comes from the save
    const hour = new Date().getHours();
    const outbreak = grass ? outbreakOn(g, map.id, day) : null;
    const setup = rng && rollWild(zone, g.combo, rng, hour, outbreak ?? undefined);
    if (!setup) return;
    if (!this.store.hasFlag('first-battle')) this.store.setFlag('first-battle');
    this.noteNight(setup.foeSpecies, hour);
    this.start(setup);
  }

  /** Remember what was met after dark (the map shows it). */
  private noteNight(species: string, hour: number): void {
    if (timeBand(hour) === 'night' && !this.store.hasFlag(nightSeenFlag(species))) this.store.setFlag(nightSeenFlag(species));
  }

  /** Cast the Old Rod at the faced water tile; resolves to a bite or a shrug. */
  fish(m: MapDef): void {
    const g = this.store.game();
    if (!g) return;
    if ((g.bag['old-rod'] ?? 0) <= 0) {
      this.store.showToast('The water is calm. A fishing rod might change that…');
      return;
    }
    if (!m.fishing || g.party.length === 0) {
      this.store.showToast('Not even a nibble.');
      return;
    }
    if (!g.flags['cast-rod']) this.store.setFlag('cast-rod');
    this.store.showToast('You cast the Old Rod… …', 1400);
    if (this.fishTimer) clearTimeout(this.fishTimer);
    this.fishTimer = setTimeout(() => this.reelIn(m), 900);
  }

  /** Reel the line in empty (the adventure was left while waiting for a bite). */
  cancelCast(): void {
    if (this.fishTimer) clearTimeout(this.fishTimer);
    this.fishTimer = null;
  }

  private reelIn(m: MapDef): void {
    const g = this.store.game();
    if (this.store.phase() !== 'overworld' || !g || g.map !== m.id) return;
    const rng = this.store.draw('fish');
    if (!rng) return;
    // Written at once: a miss must not be re-rolled by reloading.
    this.store.persist();
    // Angler's Luck (Tide Badge) raises the bite rate.
    const hour = new Date().getHours();
    const setup = rollWild(fishingZone(m.fishing!, g.badges), g.combo, rng, hour);
    if (!setup) {
      this.store.showToast('Not even a nibble.');
      return;
    }
    this.store.setFlag('hooked');
    this.store.showToast('A bite!');
    this.noteNight(setup.foeSpecies, hour);
    this.start({ ...setup, fishing: true });
  }

  /** The generator for the next thrown ball, counted and written before its result is shown. */
  catchRng(): SeededRng | null {
    const rng = this.store.draw('catch');
    this.store.persist();
    return rng;
  }

  startTrainer(trainer: TrainerDef, portrait?: string): void {
    if (!trainer.team.length) return;
    // the taunt is spoken on the battle's VS screen
    this.start(trainerSetup(trainer, portrait));
  }

  /** "!", then the trainer walks up to the player, then the battle. */
  spotted(seen: NonNullable<ReturnType<typeof trainerInSight>>): void {
    const g = this.store.game();
    const from = this.world.npcPos()[seen.npcId];
    if (this.approach() || !g || !from || !seen.trainer.team.length) return;
    this.cancelCast(); // a bite now would start a second battle
    const reduced = reducedMotion();
    const alertMs = reduced ? APPROACH.reducedAlert : APPROACH.alert;
    this.approachHome = from;
    this.approach.set({ npcId: seen.npcId, alertMs });
    this.sfx.play('encounter');

    const dx = Math.sign(g.x - from.x), dy = Math.sign(g.y - from.y);
    let steps = reduced ? 0 : Math.abs(g.x - from.x) + Math.abs(g.y - from.y) - 1;
    let at = from;
    const walk = (): void => {
      if (steps-- > 0) {
        at = { ...at, x: at.x + dx, y: at.y + dy };
        this.world.npcPos.update((all) => ({ ...all, [seen.npcId]: at }));
        this.approachTimer = setTimeout(walk, APPROACH.step);
        return;
      }
      this.approachTimer = setTimeout(() => {
        this.startTrainer(seen.trainer, seen.portrait);
        // back to their post behind the battle screen, so no path stays blocked afterwards
        this.cancelApproach();
      }, reduced ? 0 : APPROACH.pause);
    };
    this.approachTimer = setTimeout(walk, alertMs);
  }

  /** Call off the trainer on the way (the adventure was left or restarted). */
  cancelApproach(): void {
    if (this.approachTimer) clearTimeout(this.approachTimer);
    this.approachTimer = null;
    const pending = this.approach();
    const home = this.approachHome;
    if (pending && home) this.world.npcPos.update((all) => ({ ...all, [pending.npcId]: home }));
    this.approachHome = null;
    this.approach.set(null);
  }

  /** Reward + flag (+ badge) after beating a trainer. */
  finishTrainer(reward: number, flag?: string, badge?: string): void {
    const g = this.store.game();
    if (!g) return;
    const paid = { ...g, money: g.money + reward };
    // A Crystal Warden counts for the run: no flag, and no rematch to book.
    const floor = flag?.startsWith('depths-guard:') ? Number(flag.slice('depths-guard:'.length)) : null;
    this.store.game.set(floor === null ? paid : guardianWon(paid, floor));
    if (flag && floor === null) this.store.setFlag(flag);
    if (badge) this.store.awardBadge(badge);
    if (flag && floor === null && this.battleSetup()?.elite) this.bookRematch(flag);
    this.store.persist();
  }

  private bookRematch(flag: string): void {
    const g = this.store.game();
    if (!g) return;
    const r = recordRematchWin(g, flag, forageDay());
    this.store.game.set(r.save);
    if (r.prize) this.store.showToast(this.i18n.t('Rematch prize: {0} ×{1}', [tr(ITEMS[r.prize.item].name), r.prize.qty]));
  }

  /** Mid-battle checkpoint (after every turn): the party as it stands plus the fight's state. */
  saveBattle(party: PartyMon[], battle: BattleCheckpoint): void {
    const g = this.store.game();
    if (g) this.store.commit({ ...g, party, battle });
  }

  /** End the current battle and return to the overworld. */
  end(): void {
    const g = this.store.game();
    if (g?.battle) this.store.commit(withoutBattle(g));
    this.battleSetup.set(null);
    this.store.phase.set('overworld');
  }

  /** A saved battle could not be rebuilt (offline): back to the title, checkpoint kept. */
  suspend(): void {
    this.battleSetup.set(null);
    this.store.phase.set('title');
    this.store.refreshSlots();
  }

  /** A successful catch extends (or restarts) the chain. */
  bumpCatchCombo(species: string): void {
    const g = this.store.game();
    if (!g) return;
    const combo = bumpCombo(g.combo, species);
    this.store.commit({ ...g, combo });
    if (combo.count >= 2) this.store.showToast(`🔗 Catch combo ${combo.count}×! Shiny odds rising…`, 2600);
  }

  /** A wild battle that ends without a catch snaps the chain. */
  breakCatchCombo(): void {
    const g = this.store.game();
    if (!g?.combo) return;
    if (g.combo.count >= 3) this.store.showToast(`The ${titleCase(g.combo.species)} combo broke…`, 2200);
    this.store.commit({ ...g, combo: undefined });
  }
}
