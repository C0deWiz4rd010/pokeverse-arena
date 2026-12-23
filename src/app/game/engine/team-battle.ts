/**
 * Party-aware battle engine for 3-v-3 (and N-v-N) matches with real switching.
 *
 * Where {@link Battle} is a 1-v-1 duel, `TeamBattle` owns two parties, a single
 * **persistent field** (weather / terrain / entry hazards survive switches) and
 * per-Pokémon side state (status and HP persist; stat stages reset on switch-out,
 * as in the games). Each turn a side may use a move *or* switch — switches resolve
 * first, trigger entry hazards and switch-in abilities (Intimidate, weather/terrain
 * setters) and heal Regenerator holders on the way out.
 *
 * It shares all the *mechanics* (damage pipeline, status rules, weather/terrain/
 * hazard maths, stage tables) with the rest of the engine via the pure modules,
 * and drives every random branch through a {@link SeededRng} so matches stay
 * reproducible. The headless tournament simulator and the interactive match UI
 * both run on it.
 */
import { SeededRng } from '../../core/utils/rng';
import type { PokemonType } from '../../core/utils/type-chart';
import { battlerGrounded, sideTypes } from './damage';
import { chooseAiMove, estimateDamage, type AiContext, type AiTier } from './ai';
import { BattleCore, PERMANENT_TURNS, other } from './battle-core';
import { applyBossPhase, capBossDamage, phaseDue, pickStrike, BOSS_SCRIPTS } from './boss';
import { barrierLine } from './core-shared';
import { hasOmen, type OmenId } from './omens';
import type { MoveLock } from './move-choice';
import { effectivenessRuled, type BattleRules } from './rules';
import type { BossScriptId, BossState } from './boss';
import { freshStages } from './stat-stages';
import { rollSleepTurns, type StatusCondition } from './status';
import type { Weather } from './weather';
import type { Terrain } from './terrain';
import { resolveSwitchInHazards, type HazardEntry } from './hazards';
import { abilityById } from './abilities';
import { itemById } from './items';
import {
  freshField,
  freshVolatiles,
  type Battler,
  type BattleEvent,
  type BattleMove,
  type BattleSide,
  type Field,
  type SideIndex,
} from './battle-types';

/**
 * A side's choice for a turn. `pass` forfeits the side's action (the other side
 * still acts) — used by the RPG battle when the player throws a ball, uses an
 * item, or fails to run, so the opponent gets its free turn.
 *
 * `pivotTo` decides what a pivot move (U-turn, Volt Switch, Flip Turn) does when it hits: a
 * bench index (or `'auto'` for the AI's pick) switches the user out right away, mid-turn, so the
 * replacement takes the slower foe's attack. Without it the switch is owed after the turn
 * (`mustSwitch`), which lets an interactive UI ask the player.
 */
export type TeamAction =
  | { type: 'move'; index: number; tera?: boolean; pivotTo?: number | 'auto' }
  | { type: 'switch'; to: number }
  | { type: 'pass' };

function makeSide(battler: Battler, startHp?: number): BattleSide {
  const maxHp = battler.stats.hp;
  const hp =
    startHp === undefined || !Number.isFinite(startHp)
      ? maxHp
      : Math.max(0, Math.min(startHp, maxHp));
  return {
    battler,
    currentHp: hp,
    maxHp,
    pp: battler.moves.map((m) => m.pp ?? Infinity),
    status: 'none',
    sleepTurns: 0,
    toxicCounter: 0,
    stages: freshStages(),
    volatiles: freshVolatiles(),
    itemUsed: false,
  };
}

export interface TeamBattleOptions {
  rules?: BattleRules;
  aiTier?: AiTier;
  startHpA?: readonly number[];
  startHpB?: readonly number[];
  /** Pre-existing status conditions carried into battle (RPG field status). */
  startStatusA?: readonly StatusCondition[];
  startStatusB?: readonly StatusCondition[];
  /** A persistent battlefield condition active from the first turn (gym fields). */
  field?: { weather?: Weather; terrain?: Terrain };
  /** Phase script of side 1's last team member. */
  boss?: BossScriptId;
  /** Side 0 cannot Terastallize. */
  teraLocked?: boolean;
  /** Side 0 cannot switch voluntarily. */
  noSwitch?: boolean;
}

export type { MoveLock } from './move-choice';

/** A newcomer as it walked in, before hazards or the rest of the turn changed it. */
export interface SwitchSnapshot {
  readonly battler: Battler;
  readonly currentHp: number;
  readonly maxHp: number;
  readonly status: StatusCondition;
}

export interface TeamBattleState {
  parties: [BattleSide[], BattleSide[]];
  active: [number, number];
  field: Field;
  turn: number;
  finished: boolean;
  winner: SideIndex | null;
  /** Each team may Terastallize once per battle. */
  teraUsed: [boolean, boolean];
  /** A pivot move (U-turn…) hit: that side owes a switch after the turn. */
  pendingPivot: [boolean, boolean];
  boss: BossState | null;
  omens: readonly OmenId[];
}

export class TeamBattle {
  readonly state: TeamBattleState;
  private readonly rng: SeededRng;
  private readonly rules?: BattleRules;
  private readonly aiTier: AiTier;
  private readonly noSwitch: boolean;
  private readonly core: BattleCore;
  private started = false;
  /** The side whose last Pokémon went down first (it loses a double wipe). */
  private firstWiped: SideIndex | null = null;
  /** Kept beside the events (not inside them), so event logs stay plain replay data. */
  private readonly switchSnapshots = new WeakMap<BattleEvent, SwitchSnapshot>();
  /** The turn of each side's last voluntary switch (ping-pong damping for the AI). */
  private readonly lastSwitchTurn: [number, number] = [-1, -1];
  /** This turn's pivot targets per side (see {@link TeamAction}). */
  private pivotTo: [number | 'auto' | undefined, number | 'auto' | undefined] = [
    undefined,
    undefined,
  ];

  constructor(
    teamA: readonly Battler[],
    teamB: readonly Battler[],
    seed: number | string = Date.now(),
    opts: TeamBattleOptions = {},
  ) {
    this.rng = new SeededRng(seed);
    // Mirror Sky is the inverse chart, whether or not the caller said so.
    this.rules =
      hasOmen(opts.rules, 'mirror-sky') && !opts.rules?.inverse
        ? { ...opts.rules, inverse: true }
        : opts.rules;
    this.aiTier = opts.aiTier ?? 'strong';
    this.noSwitch = opts.noSwitch === true;
    const a = teamA.map((m, i) => makeSide(m, opts.startHpA?.[i]));
    const b = teamB.map((m, i) => makeSide(m, opts.startHpB?.[i]));
    this.applyStartStatus(a, opts.startStatusA);
    this.applyStartStatus(b, opts.startStatusB);
    const field = freshField();
    // A gym field is permanent: it comes back whenever a timed weather / terrain ends.
    if (opts.field?.weather) {
      field.weather = opts.field.weather;
      field.weatherTurns = PERMANENT_TURNS;
      field.baseWeather = opts.field.weather;
    }
    if (opts.field?.terrain) {
      field.terrain = opts.field.terrain;
      field.terrainTurns = PERMANENT_TURNS;
      field.baseTerrain = opts.field.terrain;
    }
    if (hasOmen(this.rules, 'backwards-clock')) field.trickRoom = PERMANENT_TURNS;
    if (hasOmen(this.rules, 'minefield')) {
      for (const hazards of field.hazards) {
        hazards['stealth-rock'] = 1;
        hazards.spikes = 1;
      }
    }
    const crystals = hasOmen(this.rules, 'open-crystals');
    if (crystals) {
      for (const s of [...a, ...b]) s.terastallized = s.battler.teraType ?? s.battler.types[0];
    }
    this.state = {
      parties: [a, b],
      active: [firstLiving(a), firstLiving(b)],
      field,
      turn: 0,
      finished: false,
      winner: null,
      teraUsed: [crystals || opts.teraLocked === true, crystals],
      pendingPivot: [false, false],
      boss: opts.boss ? { script: opts.boss, fired: false, strike: null, reached: false } : null,
      omens: opts.rules?.omens ?? [],
    };
    this.core = new BattleCore({
      rng: this.rng,
      rules: this.rules,
      field: this.state.field,
      active: (side) => this.active(side),
      finished: () => this.state.finished,
      // A KO is logged right where it happens; the match ends once a whole party is down.
      noteFaint: (side) => this.noteFaint(side),
      onHits: (defender, events) => this.logFaint(defender, events),
      onIndirect: (side, events) => this.logFaint(side, events),
      afterResidual: (side) => this.active(side).currentHp <= 0,
      onPivot: (side, events) => this.pivot(side, events),
      moveOverride: (side, move) => this.strikeMove(side, move),
      capDamage: (side, amount) =>
        side === 1 && this.state.boss && this.aceActive()
          ? capBossDamage(this.state.boss, this.active(1), amount)
          : amount,
    });
  }

  /** A pivot move hit: switch out right away (target known) or owe the switch after the turn. */
  private pivot(side: SideIndex, events: BattleEvent[]): void {
    const bench = this.benchedSwitches(side);
    // Nothing left to switch to, or nothing left to fight.
    if (!bench.length || this.survivors(other(side)) === 0) return;
    const wanted = this.pivotTo[side];
    if (wanted === undefined) {
      this.state.pendingPivot[side] = true;
      return;
    }
    const to =
      typeof wanted === 'number' && bench.includes(wanted)
        ? wanted
        : (this.bestSwitch(side, true) ?? bench[0]!);
    this.switchIn(side, to, events, true);
  }

  private noteFaint(side: SideIndex): void {
    const lastOne = this.state.parties[side].every(
      (s, i) => i === this.state.active[side] || s.currentHp <= 0,
    );
    if (lastOne) this.firstWiped ??= side;
  }

  /** How the Pokémon of a `switch` event of this battle looked when it came in. */
  switchSnapshot(event: BattleEvent): SwitchSnapshot | undefined {
    return this.switchSnapshots.get(event);
  }

  private logFaint(side: SideIndex, events: BattleEvent[]): void {
    const s = this.active(side);
    if (s.currentHp <= 0) events.push({ kind: 'faint', side, name: s.battler.name });
  }

  /** Seed carried-in statuses onto living sides (sleepers get fresh sleep turns). */
  private applyStartStatus(sides: BattleSide[], statuses?: readonly StatusCondition[]): void {
    if (!statuses) return;
    sides.forEach((s, i) => {
      const status = statuses[i];
      if (!status || status === 'none' || s.currentHp <= 0) return;
      s.status = status;
      if (status === 'sleep') s.sleepTurns = rollSleepTurns((a, b) => this.rng.int(a, b));
    });
  }

  active(side: SideIndex): BattleSide {
    return this.state.parties[side][this.state.active[side]]!;
  }

  /** Indices of benched, non-fainted Pokémon a side could switch to. */
  benchedSwitches(side: SideIndex): number[] {
    return this.state.parties[side]
      .map((_s, i) => i)
      .filter((i) => i !== this.state.active[side] && this.state.parties[side][i]!.currentHp > 0);
  }

  /** A side must switch when its active Pokémon fainted (or pivoted out) and the team lives. */
  mustSwitch(side: SideIndex): boolean {
    const owes = this.active(side).currentHp <= 0 || this.state.pendingPivot[side];
    return owes && this.benchedSwitches(side).length > 0;
  }

  /** The move a side is locked into this turn (charging, Encore, Choice lock), or null. */
  forcedMove(side: SideIndex): number | null {
    return this.core.forcedMoveIndex(side);
  }

  /** True when the side's active Pokémon has no PP left and can only Struggle. */
  mustStruggle(side: SideIndex): boolean {
    return this.core.mustStruggle(side);
  }

  /** Whether the side may still Terastallize this battle. */
  canTerastallize(side: SideIndex): boolean {
    return !this.state.teraUsed[side] && this.active(side).currentHp > 0;
  }

  /** Whether rules allow a voluntary switch; says nothing about the bench. */
  canSwitch(side: SideIndex): boolean {
    return !(side === 0 && this.noSwitch);
  }

  /** Why the side's active cannot choose this move right now, or null. */
  moveLock(side: SideIndex, index: number): MoveLock | null {
    return this.core.moveLock(side, index);
  }

  survivors(side: SideIndex): number {
    return this.state.parties[side].filter((s) => s.currentHp > 0).length;
  }

  hp(side: SideIndex): number[] {
    return this.state.parties[side].map((s) => s.currentHp);
  }

  /**
   * HP to carry into the next battle. A side can win a double wipe with nobody standing; its
   * last Pokémon then hangs on with 1 HP, or the next battle would start with a beaten team.
   */
  carriedHp(side: SideIndex): number[] {
    const hp = this.hp(side);
    if (this.state.winner === side && this.survivors(side) === 0) hp[this.state.active[side]] = 1;
    return hp;
  }

  /**
   * An independent copy to play ahead on. Battlers are shared (the engine replaces them, never
   * edits them); everything that changes is copied, and the original's RNG is left alone.
   * Without a seed the copy continues with the original's dice.
   */
  fork(seed: number | string = this.rng.snapshot): TeamBattle {
    const [a, b] = this.state.parties;
    const copy = new TeamBattle(
      a.map((s) => s.battler),
      b.map((s) => s.battler),
      seed,
      {
        rules: this.rules,
        aiTier: this.aiTier,
        boss: this.state.boss?.script,
        noSwitch: this.noSwitch,
      },
    );
    const to = copy.state;
    to.parties = [a.map(cloneSide), b.map(cloneSide)];
    to.active = [...this.state.active];
    // The core holds on to the field object, so it is filled rather than replaced.
    Object.assign(to.field, structuredClone(this.state.field));
    to.turn = this.state.turn;
    to.finished = this.state.finished;
    to.winner = this.state.winner;
    to.teraUsed = [...this.state.teraUsed];
    to.pendingPivot = [...this.state.pendingPivot];
    to.boss = this.state.boss && structuredClone(this.state.boss);
    copy.started = this.started;
    copy.firstWiped = this.firstWiped;
    copy.lastSwitchTurn[0] = this.lastSwitchTurn[0];
    copy.lastSwitchTurn[1] = this.lastSwitchTurn[1];
    copy.core.copyTransientFrom(this.core);
    return copy;
  }

  /* ----------------------------------------------------------- AI helpers */

  /**
   * Pick an action for a CPU side: switch when badly outmatched (but never twice in a row),
   * else the best move — Terastallizing when it pays off and pivoting straight to the best
   * bench member.
   */
  chooseAction(side: SideIndex, tier: AiTier = this.aiTier): TeamAction {
    // An announced strike is a promise: no switch, no Tera, no second thoughts.
    const strike = side === 1 ? this.strikeAt(this.state.turn + 1) : null;
    if (strike) return { type: 'move', index: strike.moveIndex };
    const me = this.active(side);
    const foe = this.active(other(side));
    // Ping-pong damping: no voluntary switch right after the last one.
    const justSwitched = this.lastSwitchTurn[side] >= this.state.turn;
    // A recharging boss ace stays in: that turn is the player's opening.
    const held = justSwitched || !this.canSwitch(side) || (side === 1 && this.bossRecharging());
    const swap = held ? null : this.bestSwitch(side);
    // Only switch when the active is clearly outmatched and a safe pivot exists.
    if (swap !== null && this.outmatched(me, foe) && !this.canKo(side)) {
      return { type: 'switch', to: swap };
    }
    const index = this.aiMove(side, tier);
    const move = this.core.moveFor(side, this.core.resolveMoveIndex(side, index));
    const action: Extract<TeamAction, { type: 'move' }> = { type: 'move', index };
    if (this.shouldTerastallize(side, index, tier)) action.tera = true;
    if (move.pivot) action.pivotTo = 'auto';
    return action;
  }

  private aiContext(side: SideIndex, attacker = this.active(side)): AiContext {
    return {
      attacker,
      defender: this.active(other(side)),
      field: this.state.field,
      rng: this.rng,
      rules: this.rules,
      attackerIndex: side,
      defenderBench: this.benchedSwitches(other(side)).length,
      allowed: hasOmen(this.rules, 'no-repeat') ? this.core.usableMoveIndices(side) : undefined,
    };
  }

  private aiMove(side: SideIndex, tier: AiTier): number {
    return chooseAiMove(this.aiContext(side), tier);
  }

  /** Whether a move the side can actually use right now (lock, PP, Taunt) knocks the foe out. */
  private canKo(side: SideIndex): boolean {
    const ctx = this.aiContext(side);
    return this.core
      .usableMoveIndices(side)
      .some((i) => estimateDamage(ctx.attacker.battler.moves[i]!, ctx) >= ctx.defender.currentHp);
  }

  /**
   * CPU Terastallization (strong / elite tiers, Pokémon with an assigned Tera type): when the
   * Tera boost turns the chosen attack into a KO, or when the Tera type turns a weakness to the
   * foe's STAB into a resistance.
   */
  private shouldTerastallize(side: SideIndex, index: number, tier: AiTier): boolean {
    if (tier !== 'strong' && tier !== 'elite') return false;
    if (!this.canTerastallize(side)) return false;
    const me = this.active(side);
    const tera = me.battler.teraType;
    if (!tera || me.terastallized) return false;
    const foe = this.active(other(side));
    const move = this.core.moveFor(side, this.core.resolveMoveIndex(side, index));
    if (move.type === tera && move.power > 0 && move.damageClass !== 'status') {
      const now = estimateDamage(move, this.aiContext(side));
      const after = estimateDamage(move, this.aiContext(side, { ...me, terastallized: tera }));
      if (now < foe.currentHp && after >= foe.currentHp) return true;
    }
    const hpFrac = me.currentHp / Math.max(1, me.maxHp);
    return (
      hpFrac > 0.4 &&
      this.worstStabHit(foe, sideTypes(me)) >= 2 &&
      this.worstStabHit(foe, [tera]) < 1
    );
  }

  /** The strongest multiplier the foe's STAB types (rule-aware, Tera-aware) deal to `types`. */
  private worstStabHit(foe: BattleSide, types: readonly PokemonType[]): number {
    return Math.max(...sideTypes(foe).map((t) => effectivenessRuled(t, types, this.rules)));
  }

  /** True when the foe has a STAB type that hits the active for ≥2× (rules and Tera included). */
  private outmatched(me: BattleSide, foe: BattleSide): boolean {
    return this.worstStabHit(foe, sideTypes(me)) >= 2;
  }

  /**
   * Best benched Pokémon against the foe's STAB: lowest worst-case multiplier, ties broken by HP
   * fraction; candidates the entry hazards would knock out are skipped. Unless `relaxed`, only a
   * candidate that actually resists counts.
   */
  private bestSwitch(side: SideIndex, relaxed = false): number | null {
    const foe = this.active(other(side));
    let best: number | null = null;
    let bestMult = Infinity;
    let bestHp = -1;
    for (const i of this.benchedSwitches(side)) {
      const cand = this.state.parties[side][i]!;
      if (this.hazardDamage(side, cand) >= cand.currentHp) continue;
      const worst = this.worstStabHit(foe, sideTypes(cand));
      const hp = cand.currentHp / Math.max(1, cand.maxHp);
      if (worst < bestMult || (worst === bestMult && hp > bestHp)) {
        bestMult = worst;
        bestHp = hp;
        best = i;
      }
    }
    return relaxed || bestMult < 1 ? best : null;
  }

  /** The entry-hazard damage a Pokémon would take switching in on `side`. */
  private hazardDamage(side: SideIndex, s: BattleSide): number {
    return this.hazardsFor(side, s).damage;
  }

  private hazardsFor(side: SideIndex, s: BattleSide): HazardEntry {
    const hz = this.state.field.hazards[side];
    const none: HazardEntry = { damage: 0, status: 'none', messages: [], clearsToxicSpikes: false };
    // Heavy-Duty Boots walk straight past every hazard.
    if (itemById(s.battler.item)?.ignoresHazards) return none;
    if (hz['stealth-rock'] === 0 && hz.spikes === 0 && hz['toxic-spikes'] === 0) return none;
    const raw = resolveSwitchInHazards(
      hz,
      s.battler.name,
      sideTypes(s),
      s.maxHp,
      battlerGrounded(s),
      this.rules,
    );
    // Magic Guard takes no hazard damage (the poison from Toxic Spikes still sticks).
    return abilityById(s.battler.ability)?.magicGuard ? { ...raw, damage: 0 } : raw;
  }

  /* ----------------------------------------------------------------- boss */

  /** The boss ace: side 1's last team member. */
  private aceActive(): boolean {
    return this.state.active[1] === this.state.parties[1].length - 1;
  }

  private bossRecharging(): boolean {
    return !!this.state.boss && this.aceActive() && this.active(1).volatiles.recharging;
  }

  /** The announced strike if it lands in `turn` and the ace is there to use it. */
  private strikeAt(turn: number): NonNullable<BossState['strike']> | null {
    const strike = this.state.boss?.strike;
    return strike && strike.turn === turn && this.aceActive() && this.active(1).currentHp > 0
      ? strike
      : null;
  }

  private strikeMove(side: SideIndex, move: BattleMove): BattleMove {
    const boss = this.state.boss;
    const strike = side === 1 ? this.strikeAt(this.state.turn) : null;
    if (!boss || !strike || move !== this.active(1).battler.moves[strike.moveIndex]) return move;
    const scale = BOSS_SCRIPTS[boss.script].strikeScale;
    return { ...move, power: Math.round(move.power * scale) };
  }

  /** After residuals: retire the old strike, then start the phase once the ace is at half HP. */
  private bossTurnEnd(events: BattleEvent[]): void {
    const boss = this.state.boss;
    if (!boss) return;
    if (boss.strike && boss.strike.turn <= this.state.turn) boss.strike = null;
    const ace = this.state.parties[1].at(-1)!;
    // No phase for a match that is already decided.
    if (!phaseDue(boss, ace) || this.survivors(0) === 0) return;
    boss.fired = true;
    applyBossPhase(
      boss,
      {
        core: this.core,
        field: this.state.field,
        rules: this.rules,
        ace,
        aceActive: this.aceActive(),
        opponent: this.active(0),
      },
      events,
    );
    // An ace that owes a recharge could not keep the promise.
    if (!this.aceActive() || ace.volatiles.recharging) return;
    const index = pickStrike(this.aiContext(1), this.core.usableMoveIndices(1));
    if (index === null) return;
    const move = ace.battler.moves[index]!;
    boss.strike = { moveIndex: index, turn: this.state.turn + 1 };
    events.push({
      kind: 'intent',
      side: 1,
      move: move.name,
      type: move.type,
      // Moves are slugs here; the line reads like the "used" lines of the log.
      text: `${ace.battler.name} is preparing ${move.name.replace(/(^|-)(\w)/g, (_m, sep: string, c: string) => (sep ? ' ' : '') + c.toUpperCase())}!`,
    });
  }

  /* --------------------------------------------------------------- turn */

  /** Resolve a forced switch (after a faint). */
  forceSwitch(side: SideIndex, to: number): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (this.state.finished) return events;
    const pivoting = this.state.pendingPivot[side];
    this.state.pendingPivot[side] = false;
    this.switchIn(side, to, events, pivoting);
    // A hazard KO on the way in can end the match right here.
    this.resolveFaints(events);
    return events;
  }

  /** Auto-resolve a forced switch with the AI's best pick. */
  autoForceSwitch(side: SideIndex): BattleEvent[] {
    const options = this.benchedSwitches(side);
    const pick = this.bestSwitch(side, true) ?? options[0]!;
    return this.forceSwitch(side, pick);
  }

  /** The leads' entry abilities, ahead of the first turn; does nothing once they have fired. */
  start(): BattleEvent[] {
    const events: BattleEvent[] = [];
    if (!this.started) {
      this.started = true;
      this.applyEntryAbilities(events);
    }
    return events;
  }

  takeTurn(actionA: TeamAction, actionB: TeamAction): BattleEvent[] {
    if (this.state.finished) return [];
    const events = this.start();
    this.state.turn += 1;
    events.push({ kind: 'turn', turn: this.state.turn });

    this.core.beginTurn();

    const strike = this.strikeAt(this.state.turn);
    const actions: [TeamAction, TeamAction] = [
      actionA,
      strike ? { type: 'move', index: strike.moveIndex } : actionB,
    ];
    this.pivotTo = [
      actions[0].type === 'move' ? actions[0].pivotTo : undefined,
      actions[1].type === 'move' ? actions[1].pivotTo : undefined,
    ];

    // 1) Switches resolve first (slower side switches first matters little; use speed).
    for (const side of this.core.bySpeed()) {
      const act = actions[side];
      if (act.type === 'switch' && this.canSwitch(side)) {
        this.lastSwitchTurn[side] = this.state.turn;
        this.switchIn(side, act.to, events, true);
      }
    }

    // 2) Terastallization happens before the moves of the turn.
    for (const side of this.core.bySpeed()) {
      const act = actions[side];
      if (act.type === 'move' && act.tera && this.canTerastallize(side)) {
        this.state.teraUsed[side] = true;
        this.core.terastallize(side, events);
      }
    }

    // 3) Moves, in priority/speed order (locks and Struggle resolved against the live Pokémon).
    const picks: [number, number] = [0, 0];
    for (const side of [0, 1] as SideIndex[]) {
      const act = actions[side];
      if (act.type === 'move') picks[side] = this.core.resolveMoveIndex(side, act.index);
    }
    const movers = this.core.orderSides(
      ([0, 1] as SideIndex[]).filter((s) => actions[s].type === 'move'),
      (side) => this.core.moveFor(side, picks[side]),
    );
    for (const side of movers) {
      if (this.state.finished) break;
      // No move from a fainted Pokémon, and none into a fainted target (e.g. after an Explosion
      // KO'd both sides, or the first mover KO'd the second's target) — a mid-turn pivot
      // replacement is alive, so it is still hit.
      if (this.active(side).currentHp <= 0) continue;
      if (this.active(side === 0 ? 1 : 0).currentHp <= 0) continue;
      // An Encore that landed earlier this turn takes the announced strike away.
      if (side === 1 && strike) picks[1] = this.core.forcedMoveIndex(1) ?? picks[1];
      const from = events.length;
      this.core.executeMove(side, picks[side], events);
      // A strike that came out (hit, miss or Protect alike) costs the ace its next turn.
      if (
        side === 1 &&
        strike &&
        picks[1] === strike.moveIndex &&
        this.active(1).currentHp > 0 &&
        events.slice(from).some((e) => e.kind === 'move' && e.side === 1)
      ) {
        this.active(1).volatiles.recharging = true;
      }
    }

    if (!this.state.finished) {
      this.core.endOfTurn(events);
      this.bossTurnEnd(events);
    }
    this.resolveFaints(events);
    return events;
  }

  /* ----------------------------------------------------------- switching */

  private switchIn(side: SideIndex, to: number, events: BattleEvent[], voluntary: boolean): void {
    const party = this.state.parties[side];
    if (to < 0 || to >= party.length || party[to]!.currentHp <= 0 || to === this.state.active[side])
      return;

    const outgoing = this.active(side);
    // The badly-poisoned counter restarts whenever a Pokémon leaves the field.
    outgoing.toxicCounter = 0;
    if (voluntary && outgoing.currentHp > 0) {
      const ability = abilityById(outgoing.battler.ability);
      if (ability?.regenerator && !hasOmen(this.rules, 'no-healing')) {
        const heal = Math.floor(outgoing.maxHp / 3);
        outgoing.currentHp = Math.min(outgoing.maxHp, outgoing.currentHp + heal);
      }
      // Stat stages and volatiles reset on switch-out.
      outgoing.stages = freshStages();
      outgoing.volatiles = freshVolatiles();
    }

    this.state.active[side] = to;
    const incoming = this.active(side);
    incoming.stages = freshStages();
    incoming.volatiles = freshVolatiles();
    incoming.switchedThisTurn = true;
    const entry: BattleEvent = {
      kind: 'switch',
      side,
      name: incoming.battler.name,
      text: `${incoming.battler.name} was sent out!`,
    };
    this.switchSnapshots.set(entry, {
      battler: incoming.battler,
      currentHp: incoming.currentHp,
      maxHp: incoming.maxHp,
      status: incoming.status,
    });
    events.push(entry);

    this.applySwitchInHazards(side, events);
    // A deferred Intimidate / Download of the other side lands on the newcomer first.
    this.core.enteredField(side, events);
    if (incoming.currentHp > 0) this.core.fireEntryAbility(side, events);
  }

  private applySwitchInHazards(side: SideIndex, events: BattleEvent[]): void {
    const incoming = this.active(side);
    const hz = this.state.field.hazards[side];
    const res = this.hazardsFor(side, incoming);
    if (res.clearsToxicSpikes) this.state.field.hazards[side] = { ...hz, 'toxic-spikes': 0 };
    for (const msg of res.messages) events.push({ kind: 'status', text: msg });
    if (res.damage > 0) {
      const taken =
        side === 1 && this.state.boss && this.aceActive()
          ? capBossDamage(this.state.boss, incoming, res.damage)
          : res.damage;
      incoming.currentHp = Math.max(0, incoming.currentHp - taken);
      if (incoming.currentHp <= 0) this.noteFaint(side);
      events.push({
        kind: 'damage',
        side,
        amount: taken,
        effectiveness: 1,
        crit: false,
        remainingHp: incoming.currentHp,
        maxHp: incoming.maxHp,
      });
      if (taken < res.damage) events.push(barrierLine(incoming.battler.name));
      // A hazard KO is a real faint (logged, and the match may end).
      this.logFaint(side, events);
      this.core.checkReactiveItem(side, events);
    }
    if (res.status !== 'none' && incoming.currentHp > 0)
      this.core.inflictStatus(side, res.status, events);
  }

  private applyEntryAbilities(events: BattleEvent[]): void {
    for (const side of this.core.bySpeed()) this.core.fireEntryAbility(side, events);
  }

  /** End the match when a whole party is down (faints are logged at the KO site). */
  private resolveFaints(events: BattleEvent[]): void {
    if (this.state.finished) return;
    const aDown = this.survivors(0) === 0;
    const bDown = this.survivors(1) === 0;
    if (aDown || bDown) {
      this.state.finished = true;
      // Both wiped: whoever lost its last Pokémon first loses.
      this.state.winner = aDown && bDown ? other(this.firstWiped ?? 1) : bDown ? 0 : 1;
      events.push({ kind: 'end', winner: this.state.winner, loser: other(this.state.winner) });
    }
  }
}

function cloneSide(s: BattleSide): BattleSide {
  const v = s.volatiles;
  return {
    ...s,
    pp: [...s.pp],
    stages: { ...s.stages },
    volatiles: { ...v, encore: v.encore && { ...v.encore } },
    revealed: s.revealed && [...s.revealed],
  };
}

function firstLiving(party: BattleSide[]): number {
  const i = party.findIndex((s) => s.currentHp > 0);
  return i < 0 ? 0 : i;
}
