/**
 * Round-robin scheduling (circle method) and Swiss pairing — the non-elimination
 * tournament formats. Both produce {@link Standing} tables; the service plays the
 * fixtures (CPU matches headless, the player's interactively) and folds results
 * back in. Pure and deterministic.
 */
import type { Standing } from './standings';
import { buchholz, matchPoints } from './standings';

export interface Fixture {
  readonly aId: string;
  readonly bId: string;
}

/**
 * Full single round-robin as a list of rounds (each round is a set of fixtures
 * with no repeated trainer). Uses the circle method; a bye is inserted for odd
 * fields and filtered out.
 */
export function roundRobinSchedule(ids: readonly string[]): Fixture[][] {
  const players = [...ids];
  if (players.length % 2 === 1) players.push('__bye__');
  const n = players.length;
  const rounds: Fixture[][] = [];
  const fixed = players[0]!;
  let rotating = players.slice(1);

  for (let r = 0; r < n - 1; r++) {
    const lineup = [fixed, ...rotating];
    const fixtures: Fixture[] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = lineup[i]!;
      const b = lineup[n - 1 - i]!;
      if (a !== '__bye__' && b !== '__bye__') fixtures.push({ aId: a, bId: b });
    }
    rounds.push(fixtures);
    // Rotate all but the fixed player clockwise.
    rotating = [lineup[n - 1]!, ...rotating.slice(0, rotating.length - 1)];
  }
  return rounds;
}

/** Total number of fixtures in a round-robin of `n` players. */
export function roundRobinFixtureCount(n: number): number {
  return (n * (n - 1)) / 2;
}

/** A stable key for an unordered pair, used to avoid Swiss rematches. */
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Step budget for the backtracking pairer (plenty for a 16-trainer field). */
const PAIRING_BUDGET = 50_000;

/**
 * Swiss pairing for one round. Players are ordered by points, then Buchholz, then the
 * given power seed (`seedOrder`, strongest first — round 1 is otherwise an all-zero table),
 * then name. Within each score group the top half meets the bottom half (Dutch system),
 * and a backtracking search finds a pairing with **no rematches**; only when none exists
 * (tiny fields late in the event) does it fall back to the greedy order.
 */
export function swissPairings(
  standings: readonly Standing[],
  played: ReadonlySet<string>,
  seedOrder: readonly string[] = [],
): Fixture[] {
  const seedRank = new Map(seedOrder.map((id, i) => [id, i]));
  const bh = new Map(standings.map((s) => [s.trainerId, buchholz(s, standings)]));
  const sorted = [...standings].sort(
    (a, b) =>
      matchPoints(b) - matchPoints(a) ||
      (bh.get(b.trainerId) ?? 0) - (bh.get(a.trainerId) ?? 0) ||
      (seedRank.get(a.trainerId) ?? 999) - (seedRank.get(b.trainerId) ?? 999) ||
      a.name.localeCompare(b.name),
  );
  const ids = dutchOrder(sorted);
  let budget = PAIRING_BUDGET;

  const pairUp = (pool: readonly string[]): Fixture[] | null => {
    if (pool.length < 2) return [];
    if (--budget < 0) return null;
    const [a, ...rest] = pool as [string, ...string[]];
    for (let j = 0; j < rest.length; j++) {
      const b = rest[j]!;
      if (played.has(pairKey(a, b))) continue;
      const sub = pairUp(rest.filter((_, k) => k !== j));
      if (sub) return [{ aId: a, bId: b }, ...sub];
    }
    return null;
  };

  // An odd field gives the lowest-ranked player who can be left out a bye.
  if (ids.length % 2 === 1) {
    for (let k = ids.length - 1; k >= 0; k--) {
      const res = pairUp(ids.filter((_, i) => i !== k));
      if (res) return res;
    }
  } else {
    const res = pairUp(ids);
    if (res) return res;
  }
  return greedyPairings(ids, played);
}

/** Interleave each score group so its top half faces its bottom half (1 v 5, 2 v 6, …). */
function dutchOrder(sorted: readonly Standing[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    const pts = matchPoints(sorted[i]!);
    let j = i;
    while (j < sorted.length && matchPoints(sorted[j]!) === pts) j++;
    const group = sorted.slice(i, j).map((s) => s.trainerId);
    const half = Math.ceil(group.length / 2);
    for (let k = 0; k < half; k++) {
      out.push(group[k]!);
      if (k + half < group.length) out.push(group[k + half]!);
    }
    i = j;
  }
  return out;
}

/** Last-resort greedy pairing (may rematch) when no rematch-free pairing exists. */
function greedyPairings(ids: readonly string[], played: ReadonlySet<string>): Fixture[] {
  const used = new Set<string>();
  const fixtures: Fixture[] = [];
  for (let i = 0; i < ids.length; i++) {
    const a = ids[i]!;
    if (used.has(a)) continue;
    let partner: string | null = null;
    let fallback: string | null = null;
    for (let j = i + 1; j < ids.length; j++) {
      const b = ids[j]!;
      if (used.has(b)) continue;
      if (fallback === null) fallback = b;
      if (!played.has(pairKey(a, b))) {
        partner = b;
        break;
      }
    }
    const chosen = partner ?? fallback;
    if (chosen) {
      used.add(a);
      used.add(chosen);
      fixtures.push({ aId: a, bId: chosen });
    }
  }
  return fixtures;
}

/** Recommended number of Swiss rounds for a field of `n` (ceil(log2 n)). */
export function swissRounds(n: number): number {
  return Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));
}
