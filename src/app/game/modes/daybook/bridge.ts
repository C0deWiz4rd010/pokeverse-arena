import type { Trait } from '../../../core/api/trait-index';
import { SeededRng } from '../../../core/utils/rng';
import { FAMOUS, famousPool } from './famous';
import { puzzleSeed } from './seed';
import type { BridgeDraw } from './types';

/** What two species can have in common, in the order the screen lists it. */
export const BRIDGE_FEATURES = ['type', 'egg', 'color', 'shape'] as const;
export type BridgeFeature = (typeof BRIDGE_FEATURES)[number];

/** Features two species must share to be one step apart. */
export const MIN_SHARED = 2;
export const BRIDGE_PAR = 3;
/** Six picks and the goal. */
export const MAX_LINKS = 7;

/** The egg group of species that cannot breed; having it in common says nothing. */
export const NEVER_COUNTS = 'no-eggs';
const MIN_DEGREE = 30;
const MIN_FAMOUS_PATHS = 10;
/** Above this share of first steps that lead on to the goal, any choice would do. */
const MAX_GOOD_SHARE = 0.65;
const GOAL_TRIES = 200;
const START_TRIES = 12;

/** The features of `a` that `b` has too. Two shared types still count as one feature. */
export function sharedFeatures(a: Trait, b: Trait): BridgeFeature[] {
  const shared: BridgeFeature[] = [];
  if (a.types.some((type) => b.types.includes(type))) shared.push('type');
  if (a.eggGroups.some((group) => group !== NEVER_COUNTS && b.eggGroups.includes(group)))
    shared.push('egg');
  if (a.color === b.color) shared.push('color');
  if (a.shape === b.shape) shared.push('shape');
  return shared;
}

export const areNeighbours = (a: Trait, b: Trait): boolean =>
  a.id !== b.id && sharedFeatures(a, b).length >= MIN_SHARED;

// Built per species on demand: the whole graph would take a noticeable moment on a phone.
const graphs = new WeakMap<readonly Trait[], Map<number, ReadonlySet<number>>>();

/** Every species one step from `id`, in Dex order. */
export function neighbourIds(traits: readonly Trait[], id: number): ReadonlySet<number> {
  let graph = graphs.get(traits);
  if (!graph) graphs.set(traits, (graph = new Map<number, ReadonlySet<number>>()));
  let own = graph.get(id);
  if (!own) {
    const mon = traits[id - 1]!;
    own = new Set(traits.filter((other) => areNeighbours(mon, other)).map((other) => other.id));
    graph.set(id, own);
  }
  return own;
}

/** Fewest steps from `from` to each species within `limit`; others are absent. */
export function bridgeDistances(
  traits: readonly Trait[],
  from: number,
  limit = MAX_LINKS,
): Map<number, number> {
  const distance = new Map([[from, 0]]);
  let ring = [from];
  for (let steps = 1; steps <= limit && ring.length; steps++) {
    const next: number[] = [];
    for (const id of ring) {
      // Once every species is reached there is no need to expand the rest of the ring.
      if (distance.size === traits.length) break;
      for (const other of neighbourIds(traits, id)) {
        if (distance.has(other)) continue;
        distance.set(other, steps);
        next.push(other);
      }
    }
    ring = next;
  }
  return distance;
}

/** One shortest way from `from` to `to`, both included, over famous species where possible. */
export function shortestPath(traits: readonly Trait[], from: number, to: number): number[] {
  const distance = bridgeDistances(traits, to);
  const total = distance.get(from);
  if (total === undefined) return [];
  // Per species: the most famous species a shortest way from it to the goal can still pass.
  const best = new Map<number, { famous: number; next: number | null }>([
    [to, { famous: 0, next: null }],
  ]);
  const visit = (id: number): { famous: number; next: number | null } => {
    let found = best.get(id);
    if (found) return found;
    found = { famous: -1, next: null };
    for (const other of neighbourIds(traits, id)) {
      if (distance.get(other) !== distance.get(id)! - 1) continue;
      const rest = visit(other).famous;
      const famous = rest + (other !== to && FAMOUS.has(traits[other - 1]!.name) ? 1 : 0);
      if (famous > found.famous) found = { famous, next: other };
    }
    best.set(id, found);
    return found;
  };
  const path = [from];
  for (let id = visit(from).next; id !== null; id = visit(id).next) path.push(id);
  return path;
}

/** Start and goal exactly three steps apart; `taken` are chains already used on the page. */
export function drawBridge(
  seed: string,
  day: string,
  traits: readonly Trait[],
  taken: ReadonlySet<number>,
): BridgeDraw {
  const famous = famousPool(traits, day);
  const inPool = new Set(famous.map((mon) => mon.id));
  // An end that can only be matched by three features would be a dead end too often.
  const ends = famous.filter(
    (mon) =>
      !taken.has(mon.chain) &&
      !(mon.eggGroups.length === 1 && [NEVER_COUNTS, 'ditto'].includes(mon.eggGroups[0]!)),
  );
  const near = (id: number) => neighbourIds(traits, id);

  // The second round drops the difficulty limit; it is a safety net no day has needed so far.
  for (const maxGood of [MAX_GOOD_SHARE, 1]) {
    const rng = new SeededRng(puzzleSeed(seed, 'bridge'));
    for (let attempt = 0; attempt < GOAL_TRIES; attempt++) {
      const goal = rng.pick(ends);
      if (near(goal.id).size < MIN_DEGREE) continue;
      const distance = bridgeDistances(traits, goal.id, BRIDGE_PAR);
      const starts = ends.filter(
        (mon) =>
          distance.get(mon.id) === BRIDGE_PAR &&
          mon.chain !== goal.chain &&
          near(mon.id).size >= MIN_DEGREE,
      );
      for (let pick = 0; pick < START_TRIES && starts.length; pick++) {
        const [start] = starts.splice(rng.int(0, starts.length - 1), 1);
        let paths = 0;
        let good = 0;
        for (const first of near(start!.id)) {
          let leadsOn = false;
          for (const second of near(first)) {
            if (!near(goal.id).has(second)) continue;
            leadsOn = true;
            if (inPool.has(first) && inPool.has(second)) paths++;
          }
          if (leadsOn) good++;
        }
        if (paths >= MIN_FAMOUS_PATHS && good / near(start!.id).size <= maxGood)
          return { start: start!.id, goal: goal.id };
      }
    }
  }
  throw new Error(`daybook: no bridge for ${day}`);
}

export const linksUsed = (path: readonly number[]): number => path.length - 1;

/**
 * The path after picking `id`, with the goal appended once it is one step away. Null when the
 * pick is not allowed: not a neighbour, used before, no pick left or already across.
 */
export function extendBridge(
  traits: readonly Trait[],
  path: readonly number[],
  goal: number,
  id: number,
): number[] | null {
  const current = path[path.length - 1]!;
  if (current === goal || linksUsed(path) >= MAX_LINKS - 1) return null;
  if (id === goal || path.includes(id) || !neighbourIds(traits, current).has(id)) return null;
  return neighbourIds(traits, id).has(goal) ? [...path, id, goal] : [...path, id];
}

export interface BridgeCandidate {
  readonly id: number;
  /** Shared with the current species. */
  readonly shared: readonly BridgeFeature[];
  /** Shared with the goal. */
  readonly goalShared: readonly BridgeFeature[];
}

/**
 * What can be picked next: most features shared with the current species first, then Dex order.
 * Deliberately not sorted by closeness to the goal, which would solve the puzzle.
 */
export function bridgeCandidates(
  traits: readonly Trait[],
  path: readonly number[],
  goal: number,
): BridgeCandidate[] {
  const current = traits[path[path.length - 1]! - 1]!;
  const target = traits[goal - 1]!;
  return [...neighbourIds(traits, current.id)]
    .filter((id) => id !== goal && !path.includes(id))
    .map((id) => ({
      id,
      shared: sharedFeatures(current, traits[id - 1]!),
      goalShared: sharedFeatures(target, traits[id - 1]!),
    }))
    .sort((a, b) => b.shared.length - a.shared.length || a.id - b.id);
}

/** The candidates that share every one of `wanted` with the goal. */
export const filterCandidates = (
  candidates: readonly BridgeCandidate[],
  wanted: readonly BridgeFeature[],
): BridgeCandidate[] =>
  candidates.filter((c) => wanted.every((feature) => c.goalShared.includes(feature)));
