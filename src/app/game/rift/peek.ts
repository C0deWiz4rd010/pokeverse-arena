/**
 * What the Play page shows of Rift Hunter, read from the raw saves. `meta.ts` and `parse-run.ts`
 * would bring all Pokémon, boons and rooms along, so only what is shown is checked here; the page of
 * the game looks at the rest.
 */
import { asCount, isRecord } from '../../core/storage/guards';
import type { RiftState } from './types';

export { RIFT_META_KEY } from './facts';
export const RIFT_RUN_KEY = 'modes:rift:run';
/** The Daily Run lies beside the free one. */
export const RIFT_DAYRUN_KEY = 'modes:rift:dayrun';
/** The record of the day, for `parseDailyRun` of `run/daily-run.ts`; its result are rooms cleared. */
export const RIFT_DAILY_KEY = 'modes:rift:daily';

/** As in `map.ts`, which needs the boons; a spec compares them. */
export const PEEK_ROOMS = 15;
/** As in `meta.ts`: a run with a longer seed is none. */
export const PEEK_SEED = 100;

/** Every phase in which a run can go on. */
const OPEN: Readonly<Record<Exclude<RiftState['phase'], 'end'>, true>> = {
  fork: true,
  room: true,
  offer: true,
  shop: true,
  rest: true,
  riddle: true,
};

/** The number of the room in which the open free run stands, 1 to 15; null = there is none. */
export function peekRift(rawMeta: unknown, rawRun: unknown): number | null {
  // One with a day belongs into the other slot, and the game does not take it from here either.
  return isRecord(rawRun) && rawRun['day'] === undefined ? openRoom(rawMeta, rawRun) : null;
}

function openRoom(rawMeta: unknown, rawRun: unknown): number | null {
  if (!isRecord(rawRun) || rawRun['mode'] !== 'rift' || rawRun['v'] !== 1) return null;
  const { seed, state } = rawRun;
  if (typeof seed !== 'string' || seed.length > PEEK_SEED || !isRecord(state)) return null;
  // Counted already: its slot is only kept until the result was read.
  const settled = isRecord(rawMeta) ? rawMeta['settled'] : null;
  if (Array.isArray(settled) && settled.includes(seed)) return null;
  const { phase } = state;
  if (typeof phase !== 'string' || !Object.hasOwn(OPEN, phase)) return null;
  const room = asCount(state['room']);
  return room !== undefined && room < PEEK_ROOMS ? room + 1 : null;
}

export interface RiftDayPeek {
  /** The day it was begun on, whatever day it is now. */
  readonly day: string;
  /** The room in which it stands, 1 to 15. */
  readonly room: number;
}

/** The open Daily Run, also one of an earlier day; null = there is none. */
export function peekRiftDay(rawMeta: unknown, rawRun: unknown): RiftDayPeek | null {
  const room = openRoom(rawMeta, rawRun);
  const day = isRecord(rawRun) ? rawRun['day'] : null;
  // As in `daily.ts`: a run whose seed is not that of its day is none.
  if (room === null || typeof day !== 'string' || !isRecord(rawRun)) return null;
  return rawRun['seed'] === `rift-${day}` ? { day, room } : null;
}

export interface RiftRecord {
  /** The farthest room, 1 to 15; 0 = no run is over yet. */
  readonly best: number;
  readonly wins: number;
}

export function peekRiftRecord(rawMeta: unknown): RiftRecord {
  const meta = isRecord(rawMeta) && rawMeta['v'] === 1 ? rawMeta : {};
  const best = asCount(meta['best']) ?? 0;
  return { best: best > PEEK_ROOMS ? 0 : best, wins: asCount(meta['wins']) ?? 0 };
}
