/**
 * The damage calculator's core. It never restates a damage rule: every number comes out of the
 * engine's own hit loop, run on clones with dice that are told what to roll.
 */
import { SeededRng } from '../../core/utils/rng';
import { abilityById } from '../engine/abilities';
import { BattleCore } from '../engine/battle-core';
import {
  freshField,
  freshVolatiles,
  type BattleEvent,
  type Battler,
  type BattleMove,
  type BattleSide,
  type Field,
  type SideIndex,
} from '../engine/battle-types';
import type { CoreHost } from '../engine/core-host';
import {
  DAMAGE_ROLLS,
  battlerGrounded,
  moveEffectiveness,
  sideTypes,
  stabForSide,
} from '../engine/damage';
import type { ScreenKind } from '../engine/field-effects';
import { absorbFor, hitChance, isStatusMove, ohkoBlocked } from '../engine/move-checks';
import { resolveHits, type HitTotals } from '../engine/move-hits';
import { applyAftermath } from '../engine/secondary-effects';
import {
  BOOSTABLE_STATS,
  clampStage,
  freshStages,
  type BoostableStat,
  type Stages,
} from '../engine/stat-stages';
import { terrainBlocksPriority, type Terrain } from '../engine/terrain';
import { priorityOf } from '../engine/turn-order';
import type { Weather } from '../engine/weather';

export interface SideSetup {
  /** 1..100; the current HP is that share of the maximum, at least 1. */
  readonly hpPercent: number;
  /** Stat stages set by the user, on top of what entry abilities do. */
  readonly stages: Partial<Record<BoostableStat, number>>;
  /** Attacker only. */
  readonly status: 'none' | 'burn' | 'paralysis' | 'poison';
  readonly tera: boolean;
}

export interface CalcInput {
  readonly attacker: Battler;
  readonly defender: Battler;
  readonly move: BattleMove;
  readonly a: SideSetup;
  readonly d: SideSetup;
  readonly weather: Weather | 'auto';
  readonly terrain: Terrain | 'auto';
  /** Screens on the defender's side. */
  readonly screens: readonly ScreenKind[];
  readonly crit: boolean;
}

export type CalcBlock = 'status-move' | 'terrain' | 'ohko' | 'ability' | 'balloon' | 'immune';

export interface Range {
  readonly min: number;
  readonly max: number;
  readonly minPercent: number;
  readonly maxPercent: number;
}

export interface CalcResult {
  readonly block: CalcBlock | null;
  readonly effectiveness: number;
  readonly stab: number;
  readonly defenderHp: number;
  readonly defenderMaxHp: number;
  /** The 16 values of the first strike; empty when the move is blocked. */
  readonly rolls: readonly number[];
  /** A whole use, all strikes. */
  readonly use: Range;
  readonly strikes: readonly [number, number];
  /** 100 = never misses. */
  readonly accuracy: number;
  /** Chance that the target has fainted after 1 … 4 uses. */
  readonly ko: readonly number[];
  readonly weather: Weather;
  readonly terrain: Terrain;
  /** Stage changes made by entry abilities. */
  readonly entryStages: {
    readonly attacker: Partial<Stages>;
    readonly defender: Partial<Stages>;
  };
  /** Both set a weather or terrain at the same Speed: in battle a coin decides which stays. */
  readonly speedTie: boolean;
}

export interface Pair {
  readonly a: BattleSide;
  readonly d: BattleSide;
}

export const DEFAULT_SETUP: SideSetup = { hpPercent: 100, stages: {}, status: 'none', tera: false };

/** Dice that do what the calculator asks: a given roll, crit or not, no chance riders. */
export class FixedDice extends SeededRng {
  roll = 0;
  crit = false;
  constructor() {
    super(0);
  }
  override next(): number {
    return 0.999999;
  }
  override chance(probability: number): boolean {
    return probability >= 1 || this.crit;
  }
  override pick<T>(items: readonly T[]): T {
    return items[this.roll]!;
  }
  override int(min: number): number {
    return min;
  }
}

export const cloneSide = (s: BattleSide): BattleSide => ({
  ...s,
  pp: [...s.pp],
  stages: { ...s.stages },
  volatiles: { ...s.volatiles },
});

const clonePair = (pair: Pair): Pair => ({ a: cloneSide(pair.a), d: cloneSide(pair.d) });

function hostFor(dice: FixedDice, pair: Pair, field: Field): CoreHost {
  return {
    rng: dice,
    field,
    active: (side: SideIndex) => (side === 0 ? pair.a : pair.d),
    finished: () => false,
    noteFaint: () => undefined,
    afterResidual: () => false,
  };
}

function sideFor(battler: Battler): BattleSide {
  return {
    battler,
    currentHp: battler.stats.hp,
    maxHp: battler.stats.hp,
    pp: battler.moves.map((m) => m.pp ?? Infinity),
    status: 'none',
    sleepTurns: 0,
    toxicCounter: 0,
    stages: freshStages(),
    volatiles: freshVolatiles(),
    itemUsed: false,
  };
}

/** The two sides and the field as they stand when the move is chosen. */
export function buildPair(input: CalcInput): {
  pair: Pair;
  field: Field;
  entryStages: CalcResult['entryStages'];
  speedTie: boolean;
} {
  const pair: Pair = { a: sideFor(input.attacker), d: sideFor(input.defender) };
  const field = freshField();
  const core = new BattleCore(hostFor(new FixedDice(), pair, field));
  const tied = core.effectiveSpeed(0) === core.effectiveSpeed(1);
  // on equal Speed the battle flips a coin; here the attacker acts last, so its weather stays
  const order: SideIndex[] = tied ? [1, 0] : core.bySpeed();
  for (const side of order) core.fireEntryAbility(side, []);
  const setters =
    (input.weather === 'auto' && entrySetters(pair, 'weatherOnEntry')) ||
    (input.terrain === 'auto' && entrySetters(pair, 'terrainOnEntry'));

  const entryStages = { attacker: changed(pair.a.stages), defender: changed(pair.d.stages) };
  if (input.weather !== 'auto') {
    field.weather = input.weather;
    field.weatherTurns = input.weather === 'none' ? 0 : 5;
  }
  if (input.terrain !== 'auto') {
    field.terrain = input.terrain;
    field.terrainTurns = input.terrain === 'none' ? 0 : 5;
  }
  for (const [side, setup] of [
    [pair.a, input.a],
    [pair.d, input.d],
  ] as const) {
    for (const stat of BOOSTABLE_STATS) {
      side.stages[stat] = clampStage(side.stages[stat] + (setup.stages[stat] ?? 0));
    }
    const share = Math.min(100, Math.max(1, setup.hpPercent));
    side.currentHp = Math.max(1, Math.floor((side.maxHp * share) / 100));
    if (setup.tera) side.terastallized = side.battler.teraType ?? side.battler.types[0];
  }
  pair.a.status = input.a.status;
  for (const screen of input.screens) field.screens[1][screen] = 5;
  return { pair, field, entryStages, speedTie: tied && setters };
}

/** Whether both sides set a different weather (or terrain) on entry. */
function entrySetters(pair: Pair, key: 'weatherOnEntry' | 'terrainOnEntry'): boolean {
  const a = abilityById(pair.a.battler.ability)?.[key];
  const d = abilityById(pair.d.battler.ability)?.[key];
  return a !== undefined && d !== undefined && a !== d;
}

function changed(stages: Stages): Partial<Stages> {
  const out: Partial<Stages> = {};
  for (const stat of BOOSTABLE_STATS) if (stages[stat] !== 0) out[stat] = stages[stat];
  return out;
}

/** Why the move would do nothing, in the order the battle checks. */
export function calcBlock(pair: Pair, field: Field, move: BattleMove): CalcBlock | null {
  if (isStatusMove(move)) return 'status-move';
  const priority = priorityOf(hostFor(new FixedDice(), pair, field), 0, move);
  if (terrainBlocksPriority(field.terrain, priority, battlerGrounded(pair.d))) return 'terrain';
  if (move.ohko && ohkoBlocked(pair.a, pair.d)) return 'ohko';
  const absorb = absorbFor(pair.a, pair.d, move);
  if (absorb) return absorb.kind;
  return moveEffectiveness(move, sideTypes(pair.d)) === 0 ? 'immune' : null;
}

/** One strike of the move with a given roll; `amount` is the engine's damage event. */
export function strike(
  pair: Pair,
  field: Field,
  move: BattleMove,
  roll: number,
  crit: boolean,
): { pair: Pair; amount: number; totals: HitTotals } {
  const next = clonePair(pair);
  const dice = new FixedDice();
  dice.roll = roll;
  dice.crit = crit;
  const events: BattleEvent[] = [];
  // one strike of a multi-hit move is still a multi-hit move: the Tera power floor skips those
  const single: BattleMove = { ...move, multiHit: move.multiHit && [1, 1] };
  const totals = resolveHits(hostFor(dice, next, field), 0, 1, single, events);
  const hit = events.find((e) => e.kind === 'damage' && e.side === 1);
  return { pair: next, amount: hit?.kind === 'damage' ? hit.amount : 0, totals };
}

/** How often a multi-hit move strikes, with the chance of each count. */
export function hitCounts(move: BattleMove): readonly (readonly [number, number])[] {
  if (!move.multiHit) return [[1, 1]];
  const [min, max] = move.multiHit;
  if (min === 2 && max === 5) {
    return [
      [2, 0.35],
      [3, 0.35],
      [4, 0.15],
      [5, 0.15],
    ];
  }
  return Array.from({ length: max - min + 1 }, (_, i) => [min + i, 1 / (max - min + 1)] as const);
}

/** Everything a later strike can depend on. */
function pairKey({ a, d }: Pair): string {
  return [
    d.currentHp,
    +d.itemUsed,
    d.status,
    d.battler.item ?? '',
    ...BOOSTABLE_STATS.map((stat) => d.stages[stat]),
    a.currentHp,
    +a.itemUsed,
    a.status,
    ...BOOSTABLE_STATS.map((stat) => a.stages[stat]),
  ].join();
}

const over = ({ a, d }: Pair): boolean => a.currentHp <= 0 || d.currentHp <= 0;

/** What one strike can lead to; the roll is the only thing that varies. */
interface Outcome {
  readonly pair: Pair;
  readonly p: number;
  readonly total: number;
  readonly hp: number;
}

type Strikes = (pair: Pair) => readonly Outcome[];

/** Remembers its answers: the range and the KO table walk through the same states. */
export function strikesOf(field: Field, move: BattleMove, crit: boolean): Strikes {
  const memo = new Map<string, readonly Outcome[]>();
  return (pair) => {
    const from = pairKey(pair);
    const known = memo.get(from);
    if (known) return known;
    const outcomes = new Map<string, Outcome>();
    DAMAGE_ROLLS.forEach((_, roll) => {
      const { pair: after, totals } = strike(pair, field, move, roll, crit);
      const key = `${pairKey(after)},${totals.totalDamage},${totals.hpDamage}`;
      const p = (outcomes.get(key)?.p ?? 0) + 1 / DAMAGE_ROLLS.length;
      outcomes.set(key, { pair: after, p, total: totals.totalDamage, hp: totals.hpDamage });
    });
    const list = [...outcomes.values()];
    memo.set(from, list);
    return list;
  };
}

/**
 * Least and most damage of a whole use, over every order of rolls. Trying only the lowest and the
 * highest roll is not enough: strikes stop once the target has fainted, so two weak strikes can
 * add up to more than the one strong strike that ends it.
 */
export function useRange(start: Pair, move: BattleMove, strikes: Strikes): Range {
  const counts = hitCounts(move).map(([n]) => n);
  let min = Infinity;
  let max = 0;
  const reach = (least: number, most: number) => {
    min = Math.min(min, least);
    max = Math.max(max, most);
  };
  let run = new Map([['', { pair: start, min: 0, max: 0 }]]);
  for (let h = 1; h <= Math.max(...counts); h++) {
    const next: typeof run = new Map();
    for (const s of run.values()) {
      for (const o of strikes(s.pair)) {
        const sum = { pair: o.pair, min: s.min + o.total, max: s.max + o.total };
        if (over(o.pair)) {
          reach(sum.min, sum.max);
          continue;
        }
        const key = pairKey(o.pair);
        const have = next.get(key);
        next.set(
          key,
          have
            ? { ...sum, min: Math.min(have.min, sum.min), max: Math.max(have.max, sum.max) }
            : sum,
        );
      }
    }
    run = next;
    if (counts.includes(h)) for (const s of run.values()) reach(s.min, s.max);
  }
  const percent = (n: number) => Math.floor((n * 100) / start.d.maxHp);
  return { min, max, minPercent: percent(min), maxPercent: percent(max) };
}

interface State extends Outcome {
  readonly done: boolean;
}

function merge(states: readonly State[]): State[] {
  const map = new Map<string, State>();
  for (const s of states) {
    const key = `${pairKey(s.pair)},${s.total},${s.hp},${+s.done}`;
    const have = map.get(key);
    map.set(key, have ? { ...have, p: have.p + s.p } : s);
  }
  return [...map.values()];
}

/**
 * Chance that the target has fainted after 1, 2 … uses, over all damage rolls. Misses and random
 * critical hits are not counted.
 */
export function koChances(
  start: Pair,
  field: Field,
  move: BattleMove,
  strikes: Strikes,
  maxUses = 4,
): number[] {
  // the damage of the running use is only a yes/no unless drain or recoil need the sum
  const keepTotal = !!(move.drain || move.recoil);
  const add = (before: number, more: number) =>
    keepTotal ? before + more : Math.min(1, before + more);
  const step = (s: State): State[] =>
    strikes(s.pair).map((o) => ({
      pair: o.pair,
      p: o.p * s.p,
      done: false,
      total: add(s.total, o.total),
      hp: add(s.hp, o.hp),
    }));
  const counts = new Map(hitCounts(move));
  const most = Math.max(...counts.keys());
  // the user of Explosion is gone after one use
  const uses = move.selfKo ? 1 : maxUses;
  let states: State[] = [{ pair: start, p: 1, total: 0, hp: 0, done: false }];
  let fainted = 0;
  const out: number[] = [];
  for (let use = 0; use < uses; use++) {
    const ended: State[] = [];
    let run = states;
    for (let h = 1; h <= most; h++) {
      run = merge(run.flatMap((s) => (s.done || over(s.pair) ? [{ ...s, done: true }] : step(s))));
      const weight = counts.get(h);
      if (weight) for (const s of run) ended.push({ ...s, p: s.p * weight });
    }
    states = [];
    for (const s of ended) {
      // a user that fell to a contact effect gets no further use
      if (s.pair.a.currentHp <= 0 && s.pair.d.currentHp > 0) continue;
      const pair = clonePair(s.pair);
      const totals = { totalDamage: s.total, hpDamage: s.hp, connected: true };
      applyAftermath(hostFor(new FixedDice(), pair, field), 0, 1, move, totals, []);
      if (pair.d.currentHp <= 0) fainted += s.p;
      else if (pair.a.currentHp > 0) states.push({ pair, p: s.p, total: 0, hp: 0, done: false });
    }
    states = merge(states);
    out.push(Math.min(1, fainted));
  }
  return out;
}

export function calculate(input: CalcInput): CalcResult {
  const { pair, field, entryStages, speedTie } = buildPair(input);
  const { move, crit } = input;
  const block = calcBlock(pair, field, move);
  const counts = hitCounts(move).map(([n]) => n);
  const strikes = strikesOf(field, move, crit);
  return {
    block,
    effectiveness: moveEffectiveness(move, sideTypes(pair.d)),
    stab: stabForSide(pair.a, move),
    defenderHp: pair.d.currentHp,
    defenderMaxHp: pair.d.maxHp,
    rolls: block ? [] : DAMAGE_ROLLS.map((_, i) => strike(pair, field, move, i, crit).amount),
    use: block ? { min: 0, max: 0, minPercent: 0, maxPercent: 0 } : useRange(pair, move, strikes),
    strikes: [Math.min(...counts), Math.max(...counts)],
    accuracy: Math.floor(hitChance(move, pair.a, pair.d)),
    ko: block ? [] : koChances(pair, field, move, strikes),
    weather: field.weather,
    terrain: field.terrain,
    entryStages,
    speedTie,
  };
}

export interface KoVerdict {
  /** `guaranteed`: always fainted after `uses`; `chance`: maybe; `survives`: not within them. */
  readonly kind: 'guaranteed' | 'chance' | 'survives';
  readonly uses: number;
  /** 1..99 for `chance`, else 100 or 0. */
  readonly percent: number;
  /** For `chance`: after how many uses it is certain, if within the table. */
  readonly sureAt?: number;
}

const SURE = 1 - 1e-9;

export function koVerdict(ko: readonly number[]): KoVerdict {
  const first = ko.findIndex((p) => p > 1e-9);
  if (first < 0) return { kind: 'survives', uses: ko.length, percent: 0 };
  const p = ko[first]!;
  if (p >= SURE) return { kind: 'guaranteed', uses: first + 1, percent: 100 };
  const sure = ko.findIndex((x) => x >= SURE);
  return {
    kind: 'chance',
    uses: first + 1,
    // a chance that is not certain must never read as 0 or 100
    percent: Math.min(99, Math.max(1, Math.round(p * 100))),
    ...(sure < 0 ? {} : { sureAt: sure + 1 }),
  };
}
