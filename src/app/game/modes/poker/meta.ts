/**
 * The long-term progress of Dex Poker and a glance at its saves. The Play page and the profile read
 * this file, so it must stay small: no imports of decks, charms or the rules of a run.
 */
import type { Trait } from '../../../core/api/trait-index';
import { asCount, isRecord, type Guard } from '../../../core/storage/guards';
import { EMPTY_BOOK, isBook, mergeBooks } from './book';
import type { DeckId, PokerHints, PokerMeta, PokerState } from './types';

export { POKER_META_KEY } from './facts';
export const POKER_RUN_KEY = 'modes:poker:run';

/** Also what a run takes as its `pool`. */
const MAX_ROUNDS = 999_999;
const MAX_STAKE = 8;
const LAST_ROUND = 15;
/** Who loses before this round may not have found the star yet. */
const STAR_ROUND = 5;

export const EMPTY_META: PokerMeta = {
  v: 1,
  settled: null,
  runs: 0,
  wins: 0,
  rounds: 0,
  bestHand: 0,
  pure: 0,
  stake: { meadow: 1, tide: 1, ember: 1, grove: 1, sky: 1, dusk: 1 },
  pick: { meadow: 1, tide: 1, ember: 1, grove: 1, sky: 1, dusk: 1 },
  book: EMPTY_BOOK,
  hints: { star: null, swap: false, buy: false },
};

const DECK_KEYS = Object.keys(EMPTY_META.stake) as readonly DeckId[];

const count = (v: unknown): number => asCount(v) ?? 0;

/** One stake per deck, from 1 up to what `most` allows. */
function asStakes(v: unknown, most: (id: DeckId) => number): PokerMeta['stake'] {
  const raw = isRecord(v) ? v : {};
  const stakeOf = (id: DeckId) => Math.min(most(id), Math.max(1, count(raw[id])));
  return Object.fromEntries(DECK_KEYS.map((id) => [id, stakeOf(id)])) as Record<DeckId, number>;
}

const asSeed = (v: unknown): string | null => (typeof v === 'string' && v.length <= 100 ? v : null);

/** A save from before the hints has none of them done. */
function asHints(v: unknown): PokerHints {
  const raw = isRecord(v) ? v : {};
  return { star: asSeed(raw['star']), swap: raw['swap'] === true, buy: raw['buy'] === true };
}

/** Damaged fields fall back to empty, so one bad entry never costs the whole progress. */
export const asPokerMeta: Guard<PokerMeta> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { book } = v;
  const stake = asStakes(v['stake'], () => MAX_STAKE);
  return {
    v: 1,
    settled: asSeed(v['settled']),
    runs: count(v['runs']),
    wins: count(v['wins']),
    rounds: Math.min(MAX_ROUNDS, count(v['rounds'])),
    bestHand: count(v['bestHand']),
    pure: count(v['pure']),
    stake,
    pick: asStakes(v['pick'], (id) => stake[id]),
    book: isBook(book) ? book : EMPTY_BOOK,
    hints: asHints(v['hints']),
  };
};

/** Whether all cards of a deck share a type. */
function isPure(deck: readonly number[], traits: readonly Trait[]): boolean {
  const [first, ...rest] = deck.map((id) => traits[id - 1]?.types ?? []);
  return !!first?.some((type) => rest.every((types) => types.includes(type)));
}

/**
 * Record a run once, for settle and for seal. One that was replaced or given up keeps its rounds,
 * its combos and its best hand too; only a run that came to its end counts as played.
 */
export function applyRun(
  meta: PokerMeta,
  seed: string,
  run: PokerState,
  traits: readonly Trait[],
): PokerMeta {
  if (meta.settled === seed) return meta;
  const next: PokerMeta = {
    ...meta,
    settled: seed,
    runs: meta.runs + (run.phase === 'end' ? 1 : 0),
    rounds: Math.min(MAX_ROUNDS, meta.rounds + run.cleared),
    bestHand: Math.max(meta.bestHand, run.bestHand),
    book: mergeBooks(meta.book, run.book),
  };
  if (!run.won) return next;
  const open = Math.min(MAX_STAKE, Math.max(meta.stake[run.deckId], run.stake + 1));
  return {
    ...next,
    wins: meta.wins + 1,
    pure: meta.pure + (isPure(run.deck, traits) ? 1 : 0),
    stake: { ...meta.stake, [run.deckId]: open },
  };
}

/**
 * The stake of a new run is the one offered first next time. One that is not open yet comes down to
 * the highest that is. The same object = nothing new.
 */
export function pickStake(meta: PokerMeta, deckId: DeckId, stake: number): PokerMeta {
  const pick = Math.min(meta.stake[deckId], Math.max(1, stake));
  return pick === meta.pick[deckId] ? meta : { ...meta, pick: { ...meta.pick, [deckId]: pick } };
}

/** Something a hint asks for was done in the run `seed`. The same object = known already. */
export function learn(meta: PokerMeta, hint: keyof PokerHints, seed: string): PokerMeta {
  const value = hint === 'star' ? seed : true;
  if (meta.hints[hint] === value) return meta;
  return { ...meta, hints: { ...meta.hints, [hint]: value } };
}

/** Whether a run was lost so early that the star could have saved it, and it was never pressed. */
export function missedStar({ hints }: PokerMeta, seed: string, run: PokerState): boolean {
  const lost = run.phase === 'end' && !run.won && !run.quit;
  return lost && run.round < STAR_ROUND && hints.star !== seed;
}

/** Coins of a daily run that is over; giving up pays nothing. */
export function dailyCoins(rounds: number, quit: boolean): number {
  if (quit || rounds < 5) return 0;
  return rounds < 10 ? 30 : rounds < LAST_ROUND ? 60 : 100;
}

/** An open run as the Play page shows it. */
export interface PokerPeek {
  readonly deckId: DeckId;
  /** The day of a daily run, whatever day it is now; null = a free run. */
  readonly day: string | null;
  /** The round being played, or the next one while the shop is open. */
  readonly round: number;
}

/** The open run, from the raw meta and run saves (nothing is validated beyond need). */
export function peekPoker(rawMeta: unknown, rawRun: unknown): PokerPeek | null {
  if (!isRecord(rawRun) || rawRun['mode'] !== 'poker' || rawRun['v'] !== 1) return null;
  const { seed, day, state } = rawRun;
  if (typeof seed !== 'string' || !isRecord(state)) return null;
  // Given up in another tab, or finished.
  if (isRecord(rawMeta) && rawMeta['settled'] === seed) return null;
  if (state['phase'] !== 'play' && state['phase'] !== 'shop') return null;
  const deckId = DECK_KEYS.find((id) => id === state['deckId']);
  const cleared = asCount(state['cleared']);
  if (!deckId || cleared === undefined || cleared >= LAST_ROUND) return null;
  return { deckId, day: typeof day === 'string' ? day : null, round: cleared + 1 };
}
