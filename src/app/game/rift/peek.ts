/**
 * What the Play page shows of Rift Hunter, read from the raw saves. `meta.ts` and `parse-run.ts`
 * would bring all Pokémon, boons and rooms along, so only what is shown is checked here; the page of
 * the game looks at the rest.
 */
import { asCount, isRecord } from '../../core/storage/guards';
import type { RiftState } from './types';

export const RIFT_META_KEY = 'modes:rift:meta';
export const RIFT_RUN_KEY = 'modes:rift:run';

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

/** The number of the room in which the open run stands, 1 to 15; null = there is none. */
export function peekRift(rawMeta: unknown, rawRun: unknown): number | null {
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
