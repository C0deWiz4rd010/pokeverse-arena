/** Every score of a page, derived from its state. */
import type { Trait } from '../../../core/api/trait-index';
import { BRIDGE_PAR, linksUsed } from './bridge';
import { isFamilyMiss } from './compare';
import { correctPlaces, lineupSorted } from './lineup';
import type {
  BridgeState,
  CryState,
  DaybookState,
  DossierState,
  LineupState,
  PuzzleKind,
  Scores,
  Status,
} from './types';

export const PUZZLES: readonly PuzzleKind[] = ['dossier', 'cry', 'lineup', 'bridge'];

export const DOSSIER_GUESSES = 8;
export const CRY_TRIES = 3;
const CRY_POINTS = { audio: [100, 60, 30], card: [60, 40, 20] } as const;
export const PAGE_COINS = 40;
export const STAR_BONUS = 20;

export const statusOf = (state: DaybookState, step: number): Status => state[PUZZLES[step]!].status;

/** Wrong guesses that cost points: a miss inside the target's family does not. */
export function dossierMisses(dossier: DossierState, traits: readonly Trait[]): number {
  const { answer, guesses } = dossier;
  return guesses.filter((id) => id !== answer && !isFamilyMiss(id, answer, traits)).length;
}

/** What solving the dossier is worth now. */
export function dossierWorth(dossier: DossierState, traits: readonly Trait[]): number {
  return Math.max(10, 100 - 15 * dossier.hints - 5 * dossierMisses(dossier, traits));
}

/** Misses that used up a try: the first miss inside the family is free. */
export function cryMisses(cry: CryState, traits: readonly Trait[]): number {
  const wrong = cry.guesses.filter((id) => id !== cry.answer);
  const free = wrong.some((id) => isFamilyMiss(id, cry.answer, traits)) ? 1 : 0;
  return wrong.length - free;
}

/** What solving the cry is worth now; 0 once the tries are gone. */
export function cryWorth(cry: CryState, traits: readonly Trait[]): number {
  return CRY_POINTS[cry.mode][cryMisses(cry, traits)] ?? 0;
}

export function lineupScore(lineup: LineupState, traits: readonly Trait[]): number {
  const { status, checks, first, order, ids, key } = lineup;
  if (status === 'open' || !first || (status === 'failed' && checks < 2)) return 0;
  const sorted = lineupSorted(ids, key, traits);
  const right = (list: readonly number[]) => correctPlaces(list, sorted).filter(Boolean).length;
  const early = right(first);
  return 20 * early + (checks === 2 ? 10 * (right(order) - early) : 0);
}

export function bridgeScore(bridge: BridgeState): number {
  if (bridge.status !== 'solved') return 0;
  return Math.max(10, 100 - 15 * (linksUsed(bridge.path) - BRIDGE_PAR) - 5 * bridge.undos);
}

/** Points of one puzzle; an open one has none yet. */
export function puzzleScore(state: DaybookState, step: number, traits: readonly Trait[]): number {
  switch (PUZZLES[step]) {
    case 'dossier':
      return state.dossier.status === 'solved' ? dossierWorth(state.dossier, traits) : 0;
    case 'cry':
      return state.cry.status === 'solved' ? cryWorth(state.cry, traits) : 0;
    case 'lineup':
      return lineupScore(state.lineup, traits);
    case 'bridge':
      return bridgeScore(state.bridge);
    default:
      return 0;
  }
}

export const pageScores = (state: DaybookState, traits: readonly Trait[]): Scores =>
  [0, 1, 2, 3].map((step) => puzzleScore(state, step, traits)) as unknown as Scores;

export const total = (scores: Scores): number => scores.reduce((a, b) => a + b, 0);

export const stars = (points: number): 0 | 1 | 2 | 3 =>
  points >= 340 ? 3 : points >= 260 ? 2 : points >= 160 ? 1 : 0;

/** Coins a finished page earns, before the daily cap; giving up on all four puzzles earns none. */
export const pageCoins = (points: number): number =>
  points === 0 ? 0 : PAGE_COINS + (stars(points) === 3 ? STAR_BONUS : 0);

/** All four puzzles are closed. */
export const isFilled = (state: DaybookState): boolean =>
  PUZZLES.every((_, step) => statusOf(state, step) !== 'open');
