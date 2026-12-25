/**
 * Deterministic, seedable pseudo-random number generator (mulberry32).
 *
 * A seeded RNG makes battles reproducible: the same seed + same inputs always
 * produce the same battle log, which powers "daily challenges" and replays.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number | string) {
    this.state = typeof seed === 'string' ? SeededRng.hashString(seed) : seed >>> 0;
  }

  /** The internal state, to be saved so that a reload does not roll the dice again. */
  get snapshot(): number {
    return this.state >>> 0;
  }

  /** A generator that continues exactly where {@link snapshot} was taken. */
  static restore(snapshot: number): SeededRng {
    return new SeededRng(snapshot);
  }

  /** Float in [0, 1). */
  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /** True with the given probability (0..1). */
  chance(probability: number): boolean {
    return this.next() < probability;
  }

  /** Random element of a non-empty array. */
  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)]!;
  }

  /** A fresh in-place Fisher–Yates shuffle. */
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = this.int(0, i);
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
  }

  static hashString(value: string): number {
    let h = 1779033703 ^ value.length;
    for (let i = 0; i < value.length; i++) {
      h = Math.imul(h ^ value.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return h >>> 0;
  }
}

/**
 * Seed for one *attempt* at a battle: an optional run-level salt (the run's own seed, so two runs
 * differ), the match id and the attempt counter. A retry rolls fresh luck (crits, misses, damage
 * rolls, AI tie-breaks) while the same attempt stays reproducible. Keep fully fixed seeds only
 * where determinism is the feature (the Daily Challenge).
 */
export function attemptSeed(matchId: string, attempt: number, runSalt?: string | number): string {
  const salt = runSalt === undefined || runSalt === '' ? '' : `${runSalt}:`;
  return `${salt}${matchId}#${Math.max(0, Math.floor(attempt))}`;
}

/**
 * Seed of one derived stream of a run, e.g. `safari:2027-01-15:meet:7`. A mode that draws from
 * its own stream for every purpose and round never shifts later luck by an earlier choice, and a
 * reload repeats what was drawn instead of rolling again.
 */
export const streamSeed = (seed: string, stream: string, round: number | string): string =>
  `${seed}:${stream}:${round}`;

/** A fresh generator for that stream; ask again and it starts from the beginning. */
export const streamRng = (seed: string, stream: string, round: number | string): SeededRng =>
  new SeededRng(streamSeed(seed, stream, round));

/** Counts attempts per match id, so every retry of the same match gets its own seed. */
export class AttemptCounter {
  private readonly attempts = new Map<string, number>();

  /** The next attempt number for this match (0 on the first try). */
  next(matchId: string): number {
    const n = this.attempts.get(matchId) ?? -1;
    this.attempts.set(matchId, n + 1);
    return n + 1;
  }

  /** A fresh seed for the next attempt at `matchId`. */
  nextSeed(matchId: string, runSalt?: string | number): string {
    return attemptSeed(matchId, this.next(matchId), runSalt);
  }

  /** Forget every count (a new run starts). */
  reset(): void {
    this.attempts.clear();
  }
}

/** Build a stable daily seed string (e.g. for the daily random battle). */
export function dailySeed(prefix = 'daily'): string {
  const today = new Date().toISOString().slice(0, 10);
  return `${prefix}-${today}`;
}
