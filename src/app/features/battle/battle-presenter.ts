/**
 * Shared battle presentation — the event→log/HP/FX pipeline used by all three
 * battle UIs (quick battle, tournament match, RPG battle). Components extend
 * this base: it owns the visual state signals (log lines, HP bars, shake/flash/
 * crit/faint/send-in pulses, floating numbers) and the paced {@link playEvents}
 * walker over engine {@link BattleEvent}s; hook methods let each UI add its
 * flavour (cries, hit-stop, ace quips) without forking the pipeline.
 *
 * Lifecycle: every beat and visual timer is tracked and cancelled when the host
 * component is destroyed, so no sound, vibration or FX outlives the battle screen.
 * The player can skip the rest of a turn ({@link BattlePresenterBase.skipTurn}),
 * and the 1×/2×/3× speed scales every beat, pulse, float and Pixi particle.
 */
import {
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  type Signal,
} from '@angular/core';
import { SfxService, type SfxName } from '../../core/audio/sfx.service';
import { HapticsService, type HapticPattern } from '../../core/haptics/haptics.service';
import {
  freshField,
  freshStages,
  type Battler,
  type BattleEvent,
  type BattleSide,
  type Field,
  type SideIndex,
  type Stages,
  type StatusCondition,
  type Terrain,
  type Weather as EngineWeather,
} from '../../game/engine';
import type { PokemonType } from '../../core/utils/type-chart';
import { titleCase } from '../../core/ui/format';
import { isIndirectDamage } from '../../game/battle/damage-kind';
import { impactOf, type Impact } from '../../game/battle/impact';
import type { VoiceSpec } from '../../game/battle/impact-voice';
import type { BattleFxComponent } from './pixi/battle-fx';
import { fieldChips, stageChips, volatileChips } from './battle-view';
import { safeGet, safeSet } from '../../core/storage/safe-storage';

export { isIndirectDamage };

export type LogTone = 'crit' | 'super' | 'resist' | 'faint' | 'win' | 'switch' | 'turn';
export interface LogLine {
  /** English source text (translated by the template's `t` pipe). */
  readonly text: string;
  readonly tone?: LogTone;
  /** Values for `{0}`, `{1}` … in `text` (e.g. the turn number of a separator). */
  readonly params?: readonly (string | number)[];
  /** Whose Pokémon the line is about (see {@link BattlePresenterBase.who}); typed by a player. */
  readonly who?: string;
}
type DamageEvent = Extract<BattleEvent, { kind: 'damage' }>;
/** A floating damage/heal number drifting over a fighter. */
export interface FloatNum {
  readonly id: number;
  readonly side: SideIndex;
  readonly text: string;
  readonly cls: string;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const SPEED_KEY = 'pv:battle:speed';
const SPEEDS = [1, 2, 3] as const;
export type BattleSpeed = (typeof SPEEDS)[number];

function readSpeed(): BattleSpeed {
  try {
    const v = Number(safeGet(SPEED_KEY));
    return (SPEEDS as readonly number[]).includes(v) ? (v as BattleSpeed) : 1;
  } catch {
    return 1;
  }
}

export function effectivenessNote(mult: number): string | null {
  if (mult === 0) return "It doesn't affect the foe…";
  if (mult >= 2) return "It's super effective!";
  if (mult > 0 && mult < 1) return "It's not very effective…";
  return null;
}

/** Current HP as a whole percentage, clamped to 0–100 (a valid `aria-valuenow`). */
export function hpPercent(hp: number, max: number): number {
  if (!(max > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((hp / max) * 100)));
}

/** Per-event pacing (ms); components may override to re-pace their UI. */
export interface PresenterTimes {
  switch: number;
  move: number;
  miss: number;
  damage: number;
  heal: number;
  note: number;
  stage: number;
  faint: number;
  end: number;
}

export abstract class BattlePresenterBase {
  /* ------------------------------------------------------- visual state */
  protected readonly playerActive = signal<Battler | null>(null);
  protected readonly foeActive = signal<Battler | null>(null);
  protected readonly pHp = signal(0);
  protected readonly pMax = signal(1);
  protected readonly fHp = signal(0);
  protected readonly fMax = signal(1);
  protected readonly pStatus = signal<StatusCondition>('none');
  protected readonly fStatus = signal<StatusCondition>('none');
  protected readonly log = signal<LogLine[]>([]);
  protected readonly busy = signal(false);
  protected readonly shakeSide = signal<SideIndex | null>(null);
  protected readonly flashSide = signal<SideIndex | null>(null);
  protected readonly critSide = signal<SideIndex | null>(null);
  protected readonly enterMine = signal(false);
  protected readonly enterFoe = signal(false);
  protected readonly faintSide = signal<SideIndex | null>(null);
  protected readonly floats = signal<FloatNum[]>([]);
  private floatId = 0;
  /** The hit being presented right now: how hard it landed and on which side. */
  protected readonly punch = signal<{ readonly side: SideIndex; readonly impact: Impact } | null>(
    null,
  );
  /**
   * The log lines of the last finished turn, for a polite live region: they arrive together once
   * the turn has played, instead of one by one while it animates.
   */
  protected readonly turnReport = signal<readonly LogLine[]>([]);
  private reported: LogLine | undefined;

  /* Battle-state mirrors (stages, field, volatiles) filled by {@link applyBattleState}. */
  protected readonly pStages = signal<Stages>(freshStages());
  protected readonly fStages = signal<Stages>(freshStages());
  protected readonly engWeather = signal<EngineWeather>('none');
  protected readonly engTerrain = signal<Terrain>('none');
  protected readonly wTurns = signal(0);
  protected readonly tTurns = signal(0);
  private readonly pSide = signal<BattleSide | null>(null);
  private readonly fSide = signal<BattleSide | null>(null);
  private readonly fieldState = signal<Field>(freshField());

  protected readonly pStageChips = computed(() => stageChips(this.pStages()));
  protected readonly fStageChips = computed(() => stageChips(this.fStages()));
  /** Confusion, Substitute, Tera … of each side's active Pokémon. */
  protected readonly pStateChips = computed(() => volatileChips(this.pSide() ?? undefined));
  protected readonly fStateChips = computed(() => volatileChips(this.fSide() ?? undefined));
  /** Screens, Tailwind and Trick Room currently up. */
  protected readonly fieldChips = computed(() => fieldChips(this.fieldState()));

  /** HP as a whole percentage 0–100 (bar width and `aria-valuenow`). */
  protected readonly pHpPct = computed(() => hpPercent(this.pHp(), this.pMax()));
  protected readonly fHpPct = computed(() => hpPercent(this.fHp(), this.fMax()));

  protected readonly sfx = inject(SfxService);
  protected readonly haptics = inject(HapticsService);
  private readonly hostEl = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Set once the host component is destroyed: no more beats, sounds, vibrations or FX. */
  private disposed = false;
  /** Every pending visual timer (pulses, floats, quips) — cleared on destroy. */
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  /** Resolvers of the beats currently awaited by {@link wait} (flushed by skip / destroy). */
  private readonly pendingBeats = new Set<() => void>();
  /** The rest of the current turn plays instantly and silently (Skip button / Space). */
  protected readonly skipping = signal(false);
  /** Party UIs show a "Turn N" divider in the log for the engine's `turn` events. */
  protected showTurnSeparators = false;
  /**
   * Pulse/float clean-up timers follow the speed setting. Opt-in: only UIs whose CSS also
   * divides its animation durations by --battle-speed (Quick Battle, party matches) set it.
   */
  protected scaleVisualTimers = false;
  /** The side whose move is resolving: a damage event on the other side is that move's hit. */
  private hitFrom: SideIndex | null = null;

  /** The type of the move currently resolving (drives the impact burst). */
  protected pendingType: PokemonType | null = null;

  /** The Pixi FX layer (components provide their viewChild signal). */
  protected abstract readonly fx: Signal<BattleFxComponent | undefined>;

  protected readonly times: PresenterTimes = {
    switch: 460,
    move: 520,
    miss: 440,
    damage: 500,
    heal: 340,
    note: 300,
    stage: 270,
    faint: 700,
    end: 280,
  };

  /** Playback speed (1×/2×/3×) — divides every pacing beat; persisted app-wide. */
  protected readonly speed = signal<BattleSpeed>(readSpeed());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.dispose());
    // CSS animations (send-in, faint, floats) read --battle-speed; Pixi particles follow too.
    effect(() => this.applySpeed());
    effect(() => this.reportTurn());
  }

  private reportTurn(): void {
    const lines = this.log();
    if (this.busy()) return;
    const from = this.reported ? lines.lastIndexOf(this.reported) + 1 : 0;
    if (from >= lines.length) return;
    this.reported = lines[lines.length - 1];
    this.turnReport.set(lines.slice(from));
  }

  private applySpeed(): void {
    const speed = this.speed();
    this.hostEl.style.setProperty('--battle-speed', String(speed));
    this.fx()?.setTimeScale(speed);
  }

  /** Stop everything this presenter scheduled; awaited beats resolve so loops can exit. */
  private dispose(): void {
    this.disposed = true;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    this.flushBeats();
  }

  private flushBeats(): void {
    for (const done of [...this.pendingBeats]) done();
  }

  /** Effects, floats, sounds and vibrations run (not skipping, not destroyed). */
  protected lively(): boolean {
    return !this.disposed && !this.skipping();
  }

  private visualSpeed(): number {
    return this.scaleVisualTimers ? this.speed() : 1;
  }

  /** A tracked, destroy-safe `setTimeout` for visual clean-ups. */
  protected later(fn: () => void, ms: number): void {
    if (this.disposed) return;
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.disposed) fn();
    }, ms);
    this.timers.add(id);
  }

  /** Play a battle sound unless the turn is being skipped or the screen is gone. */
  protected sound(name: SfxName): void {
    if (this.lively()) this.sfx.play(name);
  }

  /** The hit sound, under the same gate as {@link sound}. */
  protected impactSound(spec: VoiceSpec): void {
    if (this.lively()) this.sfx.impact(spec);
  }

  /** The live "reduce motion" preference: no hit stop then. */
  protected reduced(): boolean {
    return this.haptics.reducedMotion();
  }

  /** Vibrate unless the turn is being skipped or the screen is gone. */
  protected buzz(pattern: HapticPattern): void {
    if (this.lively()) this.haptics.fire(pattern);
  }

  /**
   * Skip the rest of the turn that is playing: the remaining beats resolve at once, FX and
   * sounds stay quiet, while HP, log and state updates still happen. Ends with the batch.
   */
  protected skipTurn(): void {
    if (!this.busy() || this.disposed) return;
    this.skipping.set(true);
    this.floats.set([]);
    this.shakeSide.set(null);
    this.flashSide.set(null);
    this.critSide.set(null);
    this.punch.set(null);
    this.flushBeats();
  }

  /**
   * Space / Enter while a turn plays skips it (not while typing in a field).
   * Returns true when the key was used.
   */
  protected skipKey(event: KeyboardEvent): boolean {
    if (!this.busy() || (event.key !== ' ' && event.key !== 'Enter')) return false;
    const target = event.target;
    if (target instanceof HTMLElement) {
      if (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
        return false;
      // Only inside the battle (or with nothing focused): Space/Enter on a header link, the
      // palette or any other control keeps doing what it does.
      if (target !== document.body && !this.hostEl.contains(target)) return false;
    }
    event.preventDefault();
    this.skipTurn();
    return true;
  }

  /** True once the host component was destroyed (post-turn flows must stop). */
  protected get isDisposed(): boolean {
    return this.disposed;
  }

  protected cycleSpeed(): void {
    const next = SPEEDS[(SPEEDS.indexOf(this.speed()) + 1) % SPEEDS.length]!;
    this.speed.set(next);
    try {
      safeSet(SPEED_KEY, String(next));
    } catch {
      /* persistence is best-effort */
    }
  }

  /**
   * Speed-aware pause — use instead of `sleep` for anything the player waits on. Resolves at
   * once while skipping, and early when the turn is skipped or the component is destroyed.
   */
  protected wait(ms: number): Promise<void> {
    if (this.disposed || this.skipping()) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const done = (): void => {
        clearTimeout(id);
        this.timers.delete(id);
        this.pendingBeats.delete(done);
        resolve();
      };
      const id = setTimeout(done, ms / this.speed());
      this.timers.add(id);
      this.pendingBeats.add(done);
    });
  }

  /**
   * Pull the authoritative state of both active sides and the field from an engine into the
   * view signals (HP, status, stages, weather/terrain, volatiles, screens). Hosts call this
   * after every turn; the engine objects are mutable, so the chip computeds re-read a fresh
   * reference each time.
   */
  protected applyBattleState(me: BattleSide, foe: BattleSide, field: Field): void {
    this.pMax.set(me.maxHp);
    this.fMax.set(foe.maxHp);
    this.pHp.set(me.currentHp);
    this.fHp.set(foe.currentHp);
    this.pStatus.set(me.status);
    this.fStatus.set(foe.status);
    this.pStages.set({ ...me.stages });
    this.fStages.set({ ...foe.stages });
    this.engWeather.set(field.weather);
    this.engTerrain.set(field.terrain);
    this.wTurns.set(field.weatherTurns);
    this.tTurns.set(field.terrainTurns);
    this.pSide.set({ ...me, volatiles: { ...me.volatiles } });
    this.fSide.set({ ...foe, volatiles: { ...foe.volatiles } });
    this.fieldState.set({
      ...field,
      screens: [{ ...field.screens[0] }, { ...field.screens[1] }],
      tailwind: [field.tailwind[0], field.tailwind[1]],
    });
  }

  /** The 1–N number a key press selects (null for anything else or out of range). */
  protected digitKey(event: KeyboardEvent, count: number): number | null {
    const n = Number(event.key);
    return Number.isInteger(n) && n >= 1 && n <= count ? n : null;
  }

  /* ------------------------------------------------------------- hooks */

  /**
   * A side's active changed (switch resolved) — refresh sprites/HP from the engine. `entry` is
   * the `switch` event, for hosts that can look up how the newcomer walked in.
   */
  protected abstract syncSide(side: SideIndex, entry?: BattleEvent): void;
  /** The owner's name for the log, for screens where "your" and "the foe's" mean nothing. */
  protected who(_side: SideIndex): string | undefined {
    return undefined;
  }
  /** After a switch-in has been presented (cries, ace quips…). */
  protected onSwitched(_side: SideIndex): void {}
  /** After a faint line has been shown (cries…). */
  protected onFainted(_side: SideIndex): void {}
  /** As a hit lands, after the hit stop (callouts…). */
  protected onImpact(_side: SideIndex, _impact: Impact): void {}
  /** The engine reported the end of the battle. */
  protected onEnd(_winner: SideIndex): void {}
  /** Whether the faint pose clears after its beat (parties switch in a new mon). */
  protected clearFaintAfterBeat = true;

  /* -------------------------------------------------------- the pipeline */

  protected async playEvents(events: BattleEvent[]): Promise<void> {
    try {
      for (let i = 0; i < events.length; i++) {
        if (this.disposed) return;
        await this.present(events[i]!, events[i + 1]);
      }
    } finally {
      // A skip covers the batch that was playing; the next turn animates normally again.
      this.skipping.set(false);
    }
  }

  /** One engine event → log line, HP, FX, sound and its pacing beat. */
  private async present(ev: BattleEvent, next: BattleEvent | undefined): Promise<void> {
    const t = this.times;
    switch (ev.kind) {
      case 'turn':
        this.hitFrom = null;
        if (this.showTurnSeparators) this.append('Turn {0}', 'turn', [ev.turn]);
        break;
      case 'switch':
        this.hitFrom = null;
        this.syncSide(ev.side, ev);
        if (this.lively()) this.pulseEnter(ev.side);
        this.onSwitched(ev.side);
        this.append(ev.text, 'switch', undefined, this.who(ev.side));
        await this.wait(t.switch);
        break;
      case 'move':
        this.append(
          `${titleCase(ev.attacker)} used ${titleCase(ev.move)}!`,
          undefined,
          undefined,
          this.who(ev.side),
        );
        this.hitFrom = ev.side;
        this.pendingType = this.moveType(ev.side, ev.move);
        if (this.lively()) this.fx()?.cast(ev.side, this.pendingType);
        this.sound('whoosh');
        await this.wait(t.move);
        break;
      case 'miss':
        this.append(
          `${titleCase(ev.attacker)}'s attack missed!`,
          undefined,
          undefined,
          this.who(ev.side),
        );
        this.hitFrom = null;
        this.pendingType = null;
        await this.wait(t.miss);
        break;
      case 'damage':
        if (isIndirectDamage(ev, this.hitFrom, next)) await this.presentIndirect(ev);
        else await this.presentHit(ev);
        break;
      case 'heal': {
        const before = ev.side === 0 ? this.pHp() : this.fHp();
        const gained = Math.max(0, ev.remainingHp - before);
        if (gained > 0 && this.lively()) this.spawnFloat(ev.side, `+${gained}`, 'heal');
        if (gained > 0) this.sound('heal');
        this.setHp(ev.side, ev.remainingHp);
        if (ev.text) this.append(ev.text);
        await this.wait(t.heal);
        break;
      }
      case 'status-set':
        this.sound('status');
        if (ev.text) this.append(ev.text);
        await this.wait(t.note);
        break;
      case 'tera':
        this.sound('up');
        this.append(ev.text);
        await this.wait(t.move);
        break;
      case 'phase':
        this.sound('up');
        this.buzz('heavy');
        this.append(ev.text);
        await this.wait(t.move);
        break;
      case 'intent':
        this.sound('status');
        this.append(ev.text);
        await this.wait(t.note);
        break;
      case 'cure':
      case 'weather':
      case 'terrain':
      case 'hazard':
      case 'ability':
      case 'item':
      case 'flinch':
      case 'field':
      case 'substitute':
      case 'status':
        if (ev.text) this.append(ev.text);
        await this.wait(t.note);
        break;
      case 'stage-change':
        this.sound(ev.delta > 0 ? 'up' : 'down');
        if (ev.text) this.append(ev.text);
        await this.wait(t.stage);
        break;
      case 'faint':
        this.hitFrom = null;
        this.append(`${titleCase(ev.name)} fainted!`, 'faint', undefined, this.who(ev.side));
        this.sound('faint');
        this.buzz('heavy');
        this.onFainted(ev.side);
        this.faintSide.set(ev.side);
        await this.wait(t.faint);
        if (this.clearFaintAfterBeat) this.faintSide.set(null);
        break;
      case 'end':
        this.onEnd(ev.winner);
        await this.wait(t.end);
        break;
    }
  }

  /**
   * A move connecting. The sound and flash mark the contact; after a hit stop sized by the blow
   * the shake, particles, number and HP drop follow.
   */
  private async presentHit(ev: DamageEvent): Promise<void> {
    const before = ev.side === 0 ? this.pHp() : this.fHp();
    const lost = Math.max(0, before - ev.remainingHp);
    const type = this.pendingType ?? 'normal';
    const impact = impactOf({
      lost,
      maxHp: ev.maxHp,
      crit: ev.crit,
      effectiveness: ev.effectiveness,
      ko: ev.remainingHp === 0,
    });
    // An immunity or a boss barrier: a dull thud, nothing that would read as a hit.
    if (lost === 0 || impact.effect === 'immune') {
      const thud = impactOf({ lost: 0, maxHp: ev.maxHp, crit: false, effectiveness: 0, ko: false });
      this.impactSound({ type, impact: thud, speed: this.speed() });
      this.setHp(ev.side, ev.remainingHp);
      if (impact.effect === 'immune') this.append(effectivenessNote(0)!, 'resist');
      await this.wait(this.times.damage);
      return;
    }

    if (this.lively()) this.flashSide.set(ev.side);
    this.impactSound({ type, impact, speed: this.speed() });
    const hard = impact.crit || impact.tier === 'heavy' || impact.tier === 'massive';
    this.buzz(hard ? 'heavy' : 'impact');
    if (!this.reduced()) await this.wait(impact.freezeMs);

    if (this.lively()) {
      this.shakeSide.set(ev.side);
      this.punch.set({ side: ev.side, impact });
      if (this.pendingType) this.fx()?.impact(ev.side, this.pendingType, ev.crit, impact.power);
      const cls = `${this.dmgClass(ev.crit, ev.effectiveness)} tier-${impact.tier}`;
      this.spawnFloat(ev.side, `-${lost}`, cls);
      this.onImpact(ev.side, impact);
    }
    this.setHp(ev.side, ev.remainingHp);
    if (ev.crit) {
      if (this.lively()) this.critSide.set(ev.side);
      this.append('A critical hit!', 'crit');
    }
    const note = effectivenessNote(ev.effectiveness);
    if (note) this.append(note, ev.effectiveness >= 2 ? 'super' : 'resist');
    await this.wait(this.times.damage);
    this.shakeSide.set(null);
    this.flashSide.set(null);
    this.critSide.set(null);
    this.punch.set(null);
  }

  /**
   * Burn, poison, weather, hazards, recoil, Substitute and confusion: a soft neutral puff and a
   * light sound instead of the last move's impact. The explaining line follows as its own event.
   */
  private async presentIndirect(ev: DamageEvent): Promise<void> {
    const before = ev.side === 0 ? this.pHp() : this.fHp();
    const lost = Math.max(0, before - ev.remainingHp);
    if (this.lively()) {
      this.fx()?.chip(ev.side);
      if (lost > 0) this.spawnFloat(ev.side, `-${lost}`, 'indirect');
    }
    if (lost > 0) {
      this.sound('down');
      this.buzz('tap');
    }
    this.setHp(ev.side, ev.remainingHp);
    await this.wait(Math.round(this.times.damage * 0.6));
  }

  /* --------------------------------------------------------------- atoms */

  protected append(
    raw: string,
    tone?: LogTone,
    params?: readonly (string | number)[],
    who?: string,
  ): void {
    const text = this.withDisplayNames(raw);
    const line: LogLine = params ? { text, tone, params } : { text, tone };
    this.log.update((l) => [...l, who === undefined ? line : { ...line, who }]);
  }

  /**
   * Some engine lines name the active Pokémon by slug ("chandelure's Flash Fire…"); show the
   * display name, which the German UI can translate.
   */
  private withDisplayNames(text: string): string {
    let out = text;
    for (const mon of [this.playerActive(), this.foeActive()]) {
      const slug = mon?.name;
      if (!slug || !/^[a-z0-9-]+$/.test(slug)) continue;
      out = out.replace(new RegExp(`(?<![\\w-])${slug}(?![\\w-])`, 'g'), titleCase(slug));
    }
    return out;
  }

  protected setHp(side: SideIndex, hp: number): void {
    if (side === 0) this.pHp.set(hp);
    else this.fHp.set(hp);
  }

  /** Retrigger a side's send-out slide-in animation. */
  protected pulseEnter(side: SideIndex): void {
    const sig = side === 0 ? this.enterMine : this.enterFoe;
    sig.set(false);
    // Next microtask so the class is removed→added and the animation replays.
    queueMicrotask(() => {
      if (this.disposed) return;
      sig.set(true);
      this.later(() => sig.set(false), 520 / this.visualSpeed());
    });
  }

  /** Spawn a floating damage/heal number that drifts up and fades. */
  protected spawnFloat(side: SideIndex, text: string, cls: string): void {
    const id = ++this.floatId;
    this.floats.update((f) => [...f, { id, side, text, cls }]);
    this.later(
      () => this.floats.update((f) => f.filter((x) => x.id !== id)),
      1100 / this.visualSpeed(),
    );
  }

  protected dmgClass(crit: boolean, effectiveness: number): string {
    if (crit) return 'crit';
    if (effectiveness >= 2) return 'super';
    if (effectiveness > 0 && effectiveness < 1) return 'resist';
    return 'normal';
  }

  protected moveType(side: SideIndex, name: string): PokemonType {
    const battler = side === 0 ? this.playerActive() : this.foeActive();
    return battler?.moves.find((m) => m.name === name)?.type ?? 'normal';
  }
}
