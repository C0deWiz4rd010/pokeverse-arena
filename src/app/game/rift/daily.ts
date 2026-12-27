/**
 * The Daily Run (`docs/rift-contract.md`, section 12): one scored run a day, with the same Pokémon, map
 * and waves for everybody. Nothing of your own comes in, neither from the camp nor from the levels of
 * risk you have opened, so the same choices in the same situation bring the same cards.
 *
 * `rift.service.ts` books the day and pays the coins; the Play page looks at `peek.ts` instead, because
 * this file brings the rules of a run along.
 */
import { isRecord } from '../../core/storage/guards';
import { SeededRng } from '../../core/utils/rng';
import { KITS } from './data/kits';
import { idiv } from './fixed';
import { NO_HELP } from './help';
import { ROOMS, ROOMS_PER_ZONE, buildMap, kindOf } from './map';
import { fitToSeed, parseRun } from './parse-run';
import { PACK_ITEMS } from './perks';
import { rewardOf } from './rewards';
import { DAILY_STARTS, newRun } from './run';
import type { Perks, RiftState, RiskLevel } from './types';

export { dailyStateOf, type SafariDailyState as RiftDailyState } from '../modes/safari/daily';

export const DAILY_RISK: RiskLevel = 1;
/** All items can turn up, and no comforts. */
const DAILY_PERKS: Perks = {
  hp: 0,
  rerolls: 0,
  sparks: 0,
  items: Object.values(PACK_ITEMS).flat(),
};

/** The same for everybody on this UTC day. */
export const dailySeed = (day: string): string => `rift-${day}`;

/* ------------------------------------------------------------------ who plays */

/**
 * Marowak and Tyranitar stay out: with them the beginner of `tools/rift-sim.mjs` beats the first boss in
 * 3 and 57 of 100 runs, with everybody else in at least 82. A day has only one try, and nobody can take
 * another Pokémon.
 */
const NOT_DAILY: readonly number[] = [105, 248];
export const DAILY_HEROES: readonly number[] = KITS.map(({ species }) => species).filter(
  (species) => !NOT_DAILY.includes(species),
);

/** Days since a fixed one, for a real day 'YYYY-MM-DD'. The rules may not ask the clock, so by hand. */
export function dayNumber(day: string): number {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  // The year begins in March here, so that the odd day of leap years is its last one.
  const isEarly = month < 3;
  const y = isEarly ? year - 1 : year;
  const m = isEarly ? month + 9 : month - 3;
  return 365 * y + idiv(y, 4) - idiv(y, 100) + idiv(y, 400) + idiv(153 * m + 2, 5) + date;
}

/** Everybody once, in an order of its own for each round. */
function roundOf(n: number): number[] {
  return new SeededRng(`rift-heroes-${n}`).shuffle(DAILY_HEROES);
}

/** Who plays on this UTC day: everybody once in 16 days, and nobody on two days in a row. */
export function dailyHero(day: string): number {
  const n = dayNumber(day);
  const size = DAILY_HEROES.length;
  const round = idiv(n, size);
  const order = roundOf(round);
  // Whoever ended the last round does not begin this one. That never changes who ends it.
  if (order[0] === roundOf(round - 1).at(-1)) order.splice(0, 2, order[1]!, order[0]!);
  return order[n % size]!;
}

/* ------------------------------------------------------------------- the run */

export function dailyRun(day: string): RiftState {
  return newRun({
    species: dailyHero(day),
    risk: DAILY_RISK,
    assist: NO_HELP,
    perks: DAILY_PERKS,
    daily: true,
  });
}

/** As `parseRun`; what is the same in every Daily Run does not come from the save. */
export function parseDayRun(raw: unknown): RiftState | null {
  if (!isRecord(raw)) return null;
  return parseRun({ ...raw, daily: true, risk: DAILY_RISK, perks: DAILY_PERKS });
}

/** As `fitToSeed`; a run whose seed is not that of its day is none. */
export function fitToDay(s: RiftState, seed: string, day?: string): RiftState | null {
  return day !== undefined && seed === dailySeed(day) ? fitToSeed(s, seed) : null;
}

export type NextStart = 'free' | 'half' | 'defeat';

/**
 * What going on with this run does. Only a room begins anew: the first time that is free, the second
 * time costs half the HP you came in with, and the third time is a defeat.
 */
export function nextStart({ phase, roomRestarts }: RiftState): NextStart {
  const next = roomRestarts + 1;
  if (phase !== 'room' || next < DAILY_STARTS.half) return 'free';
  return next < DAILY_STARTS.defeat ? 'half' : 'defeat';
}

/** Whether that third time, and not a fight, has ended this run. */
export function wasLastStart({ daily, phase, roomRestarts }: RiftState): boolean {
  return daily && phase === 'end' && roomRestarts >= DAILY_STARTS.defeat;
}

/* --------------------------------------------------------------- what it brings */

/** Coins under the limit of all modes: for each cleared zone, and for winning on top. */
export const DAILY_COINS = { zone: 20, won: 20, most: 80 } as const;

/**
 * Rooms behind you, 0 to 15; 15 = won. This is the result of the day. A room without foes counts as soon
 * as you are in it.
 */
export function roomsCleared(s: RiftState, seed: string): number {
  if (s.won) return ROOMS;
  if (s.phase !== 'end') return s.phase === 'room' ? s.room : s.room + 1;
  // Whoever goes down does so in a fight that is not over.
  if (s.hp === 0) return s.room;
  // Ended by the player, in this fight or behind it: only what it gave can tell.
  return s.shards === shardsAlong(s, seed) ? s.room + 1 : s.room;
}

/** Shards of all rooms on the path, the last one too. */
function shardsAlong({ path }: RiftState, seed: string): number {
  const map = buildMap(seed);
  return path.reduce((sum, _, room) => {
    const kind = kindOf({ room, path }, map);
    const fights = kind === 'fight' || kind === 'elite' || kind === 'boss';
    return fights ? sum + rewardOf(kind, room).shards : sum;
  }, 0);
}

/** Coins of a run that is over. Whoever ends it by hand gets none, a defeat pays what was cleared. */
export function dailyCoins(s: RiftState): number {
  if (s.won) return DAILY_COINS.most;
  if (s.phase !== 'end' || s.hp > 0) return 0;
  return DAILY_COINS.zone * idiv(s.room, ROOMS_PER_ZONE);
}
