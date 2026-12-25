/** The course of a run (`docs/poker-contract.md`, section 2). A refused action returns the same state. */
import type { Trait } from '../../../core/api/trait-index';
import { awake, bossAt } from './bosses';
import { EMPTY_BOOK, noteCombos } from './book';
import { GAP, dealRound, handsOf, refill, swapSizeOf } from './deck';
import { DECKS } from './decks';
import { scoreHand } from './score';
import { income, offers } from './shop';
import { MAX_MONEY, MAX_PLAY, MAX_POINTS, MAX_REV, MAX_STREAK } from './state';
import { ROUNDS, STAKES, targetOf } from './targets';
import { trade } from './trade';
import type { BossId, DeckId, HandCtx, PokerAction, PokerState } from './types';

/** A new run with its first hand. `pool` = rounds won so far, `DAILY_POOL` in a daily run. */
export const startPoker = (seed: string, deckId: DeckId, stake: number, pool: number): PokerState =>
  dealRound(seed, {
    gen: 1,
    rev: 0,
    deckId,
    stake,
    pool,
    round: 1,
    cleared: 0,
    phase: 'play',
    won: false,
    quit: false,
    deck: DECKS[deckId].species,
    draw: [],
    hand: [],
    used: [],
    again: 0,
    hands: 0,
    swaps: 0,
    score: 0,
    prev: null,
    streak: 0,
    charms: [],
    eggs: 0,
    money: STAKES[stake - 1]!.marks,
    shop: null,
    last: null,
    bestHand: 0,
    book: EMPTY_BOOK,
  });

/** What decides the points of the next hand, for the rules, the preview and the best hand. */
export function handCtx(s: PokerState, seed: string): HandCtx {
  const { round, charms, eggs, hands, prev, streak } = s;
  const boss = bossAt(seed, s.deckId, round);
  return {
    round,
    boss,
    charms,
    eggs,
    first: hands === handsOf(boss),
    last: hands === 1,
    prev,
    streak,
  };
}

/** Whether these are 1 to `most` different places in a list of `count`. */
const isChoice = (at: readonly number[], count: number, most: number): boolean =>
  at.length > 0 &&
  at.length <= most &&
  new Set(at).size === at.length &&
  at.every((i) => Number.isInteger(i) && i >= 0 && i < count);

/** The used cards with those at these places of the hand. Sorted, see section 2 of the contract. */
const putAway = (s: PokerState, at: readonly number[]): number[] =>
  [...s.used, ...at.map((i) => s.hand[i]!)].sort((a, b) => a - b);

const withGaps = (s: PokerState, at: readonly number[]): number[] =>
  s.hand.map((slot, i) => (at.includes(i) ? GAP : slot));

/** The round is won: get paid and open the shop, or win the run. `s` still has what was left over. */
function win(
  s: PokerState,
  boss: BossId | null,
  seed: string,
  traits: readonly Trait[],
): PokerState {
  const egg = awake(s.charms, boss).includes('lucky-egg') ? 1 : 0;
  const won: PokerState = { ...s, cleared: s.cleared + 1, eggs: s.eggs + egg };
  if (s.round === ROUNDS) return { ...won, phase: 'end', won: true };
  return {
    ...won,
    phase: 'shop',
    money: Math.min(MAX_MONEY, s.money + income(s, boss)),
    draw: [],
    hand: [],
    used: [],
    again: 0,
    hands: 0,
    swaps: 0,
    score: 0,
    prev: null,
    streak: 0,
    shop: offers(seed, won, 0, traits),
  };
}

function play(
  s: PokerState,
  tapped: readonly number[],
  seed: string,
  traits: readonly Trait[],
): PokerState | null {
  if (!isChoice(tapped, s.hand.length, MAX_PLAY)) return null;
  // The order of the taps must not matter for anything.
  const at = [...tapped].sort((a, b) => a - b);
  const ctx = handCtx(s, seed);
  const ids = at.map((i) => s.deck[s.hand[i]!]!);
  const { points, best, counted } = scoreHand(
    ids.map((id) => traits[id - 1]!),
    ctx,
    traits,
  );
  const row = best === null ? 0 : best === s.prev ? s.streak + 1 : 1;
  const after: PokerState = {
    ...s,
    used: putAway(s, at),
    hands: s.hands - 1,
    score: Math.min(MAX_POINTS, s.score + points),
    prev: best,
    streak: Math.min(MAX_STREAK, row),
    last: { ids, points },
    bestHand: Math.max(s.bestHand, points),
    book: noteCombos(s.book, counted),
  };
  const isWon = after.score >= targetOf(s.round, s.stake);
  if (!isWon && after.hands > 0) return refill(seed, { ...after, hand: withGaps(s, at) });
  // Nothing is drawn after the last hand of a round.
  const over: PokerState = { ...after, hand: s.hand.filter((_, i) => !at.includes(i)) };
  return isWon ? win(over, ctx.boss, seed, traits) : { ...over, phase: 'end' };
}

function swap(s: PokerState, at: readonly number[], seed: string): PokerState | null {
  const most = swapSizeOf(s.charms, bossAt(seed, s.deckId, s.round));
  if (s.swaps < 1 || !isChoice(at, s.hand.length, most)) return null;
  return refill(seed, {
    ...s,
    used: putAway(s, at),
    hand: withGaps(s, at),
    swaps: s.swaps - 1,
  });
}

/** The state after the action, or null when it is not possible now. */
function act(
  s: PokerState,
  action: PokerAction,
  seed: string,
  traits: readonly Trait[],
): PokerState | null {
  if (s.phase === 'end') return null;
  if (action.t === 'quit') return { ...s, phase: 'end', quit: true, shop: null };
  if (s.shop)
    return action.t === 'next'
      ? dealRound(seed, { ...s, round: s.round + 1 })
      : trade(s, s.shop, action, seed, traits);
  if (action.t === 'play') return play(s, action.at, seed, traits);
  return action.t === 'swap' ? swap(s, action.at, seed) : null;
}

export function reduce(
  state: PokerState,
  action: PokerAction,
  seed: string,
  traits: readonly Trait[],
): PokerState {
  const next = act(state, action, seed, traits);
  return next ? { ...next, rev: Math.min(MAX_REV, state.rev + 1) } : state;
}
