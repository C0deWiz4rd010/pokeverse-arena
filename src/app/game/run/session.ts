/**
 * The frame of a resumable run — pure. A session is plain JSON and carries the state of its
 * random generator, so saving after every action and loading it again continues exactly where
 * it was: a reload never rolls the dice anew.
 */
import { isRecord } from '../../core/storage/guards';
import { SeededRng } from '../../core/utils/rng';
import type { ModeId } from '../modes/mode-ids';

export interface Session<S> {
  /** Version of the mode's state shape. */
  readonly v: number;
  readonly mode: ModeId;
  readonly seed: string;
  /** {@link SeededRng.snapshot} after the last action. */
  readonly rng: number;
  /** UTC day key for the one scored attempt of a day; absent in free runs. */
  readonly day?: string;
  readonly state: S;
}

export function startSession<S>(
  mode: ModeId,
  seed: string,
  init: (rng: SeededRng) => S,
  opts: { day?: string; v?: number } = {},
): Session<S> {
  const rng = new SeededRng(seed);
  const state = init(rng);
  const session = { v: opts.v ?? 1, mode, seed, rng: rng.snapshot, state };
  return opts.day === undefined ? session : { ...session, day: opts.day };
}

/** Apply one action. The given session is never changed, also when `reduce` throws. */
export function step<S>(session: Session<S>, reduce: (state: S, rng: SeededRng) => S): Session<S> {
  const rng = SeededRng.restore(session.rng);
  const state = reduce(session.state, rng);
  return { ...session, rng: rng.snapshot, state };
}

/** A stored session of this mode and version, or null when it cannot be resumed. */
export function parseSession<S>(
  raw: unknown,
  mode: ModeId,
  v: number,
  state: (raw: unknown) => S | null,
): Session<S> | null {
  if (!isRecord(raw) || raw['mode'] !== mode || raw['v'] !== v) return null;
  const { seed, rng, day } = raw;
  if (typeof seed !== 'string') return null;
  if (typeof rng !== 'number' || !Number.isInteger(rng) || rng < 0 || rng > 0xffffffff) return null;
  // A damaged day must not turn the scored run into a free one, or the other way round.
  if (day !== undefined && (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)))
    return null;
  const parsed = state(raw['state']);
  if (parsed === null) return null;
  const session = { v, mode, seed, rng, state: parsed };
  return day === undefined ? session : { ...session, day };
}
