import type { Trait } from '../../../core/api/trait-index';
import { SeededRng } from '../../../core/utils/rng';
import { famousPool } from './famous';
import { puzzleSeed } from './seed';
import type { LineupDraw, LineupState } from './types';

export type LineupKey = LineupState['key'];

export const LINEUP_SIZE = 5;
const MAX_TRIES = 5000;
/** Odd days since this one ask for the weight, even days for the height. */
const PARITY_START = '2026-07-01';

/**
 * Neighbours must differ enough to be judged and little enough to be a question. Units are those
 * of the traits (decimetres, hectograms); `giant` caps how many cards may be above that size.
 */
export const LINEUP_LIMITS = {
  h: { minRatio: 1.15, maxRatio: 2, minGap: 2, maxSpread: 6, giant: 20 },
  w: { minRatio: 1.3, maxRatio: 3, minGap: 10, maxSpread: 20, giant: 1000 },
} as const;
const MAX_GIANTS = 2;
const MAX_RARE = 1;

export function lineupKey(day: string): LineupKey {
  const days = Math.round((Date.parse(day) - Date.parse(PARITY_START)) / 86_400_000);
  return days % 2 === 0 ? 'h' : 'w';
}

export const lineupValue = (mon: Trait, key: LineupKey): number =>
  key === 'h' ? mon.height : mon.weight;

/** The right order, smallest or lightest first. */
export function lineupSorted(
  ids: readonly number[],
  key: LineupKey,
  traits: readonly Trait[],
): number[] {
  const value = (id: number) => lineupValue(traits[id - 1]!, key);
  return [...ids].sort((a, b) => value(a) - value(b));
}

/** Whether five species make a lineup without ties, obvious outliers or a row of giants. */
export function isFairLineup(mons: readonly Trait[], key: LineupKey): boolean {
  const limit = LINEUP_LIMITS[key];
  const values = mons.map((mon) => lineupValue(mon, key)).sort((a, b) => a - b);
  const steps = values.every((value, i) => {
    if (i === 0) return true;
    const below = values[i - 1]!;
    const ratio = value / below;
    return ratio >= limit.minRatio && ratio <= limit.maxRatio && value - below >= limit.minGap;
  });
  return (
    steps &&
    values[values.length - 1]! / values[0]! <= limit.maxSpread &&
    values.filter((value) => value > limit.giant).length <= MAX_GIANTS &&
    mons.filter((mon) => mon.legendary || mon.mythical).length <= MAX_RARE
  );
}

/** The five species of a page and the order they are dealt in; `taken` are chains already used. */
export function drawLineup(
  seed: string,
  day: string,
  traits: readonly Trait[],
  taken: ReadonlySet<number>,
): LineupDraw {
  const key = lineupKey(day);
  const pool = famousPool(traits, day).filter((mon) => !taken.has(mon.chain));
  const rng = new SeededRng(puzzleSeed(seed, 'lineup'));
  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const picked: Trait[] = [];
    const families = new Set<number>();
    while (picked.length < LINEUP_SIZE) {
      const mon = rng.pick(pool);
      if (families.has(mon.chain)) continue;
      families.add(mon.chain);
      picked.push(mon);
    }
    if (!isFairLineup(picked, key)) continue;

    const ids = picked.map((mon) => mon.id);
    const sorted = lineupSorted(ids, key, traits);
    let order = rng.shuffle(ids);
    // At most one card may already be in its place.
    while (correctPlaces(order, sorted).filter(Boolean).length > 1) order = rng.shuffle(order);
    return { key, ids: order, order };
  }
  throw new Error(`daybook: no lineup for ${day}`);
}

export const correctPlaces = (order: readonly number[], sorted: readonly number[]): boolean[] =>
  order.map((id, i) => id === sorted[i]);

/** The places that stay fixed after the first check. */
export const lockedPlaces = (
  first: readonly number[] | null,
  sorted: readonly number[],
): boolean[] => sorted.map((id, i) => first?.[i] === id);

/** The next unlocked place from `from` upwards (-1) or downwards (1), or null at the end. */
export function freePlace(locked: readonly boolean[], from: number, dir: -1 | 1): number | null {
  for (let i = from + dir; i >= 0 && i < locked.length; i += dir) if (!locked[i]) return i;
  return null;
}

/** Swap card `id` with the card at place `to`; null when the move is not allowed. */
export function moveCard(
  order: readonly number[],
  id: number,
  to: number,
  locked: readonly boolean[],
): number[] | null {
  const from = order.indexOf(id);
  if (from < 0 || to === from || order[to] === undefined || locked[from] || locked[to]) return null;
  const next = [...order];
  next[from] = order[to];
  next[to] = id;
  return next;
}

/** A check is open while there is one left and the order differs from the one checked before. */
export function canCheck(lineup: LineupState): boolean {
  const { status, checks, order, first } = lineup;
  return status === 'open' && checks < 2 && (!first || order.some((id, i) => id !== first[i]));
}
