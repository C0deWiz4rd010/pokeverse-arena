/**
 * Validation of a stored run (`docs/poker-contract.md`, section 5): null when anything is damaged,
 * so it is never half resumed. The limits are also those of the rules, or they could make a state
 * that does not load again.
 */
import { isRecord } from '../../../core/storage/guards';
import { NATIONAL_DEX_MAX } from '../../../core/utils/dex';
import { isBook } from './book';
import { CHARM_IDS } from './charms';
import { HAND_SIZE } from './deck';
import { DECK_IDS } from './decks';
import { ROUNDS } from './targets';
import { FEATURES, type CharmId, type PokerState, type Shop } from './types';

export const MIN_DECK = 20;
export const MAX_DECK = 40;
export const MAX_CHARMS = 5;
/** Most cards of one hand. */
export const MAX_PLAY = 5;
export const MAX_MONEY = 9_999;
export const MAX_ROLL = 60;
/** The final score holds the whole last hand, so it can be far above the target. */
export const MAX_POINTS = 99_999;
export const MAX_STREAK = 4;
/** Far more actions than a run can have (136 seen). Only a damaged save gets here and stays here. */
export const MAX_REV = 99_999;
/** The `pool` of a daily run: every charm is open, whatever the player has unlocked. */
export const DAILY_POOL = 999_999;

/** Most hands and swaps of a round, with every charm. */
const MAX_HANDS = 4;
const MAX_SWAPS = 5;
const SHOP_CARDS = 3;
const SHOP_CHARMS = 2;

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isSpecies = (v: unknown): v is number => isInt(v, 1, NATIONAL_DEX_MAX);
const isSlot = (v: unknown): v is number => isInt(v, 0, MAX_DECK - 1);
const isCharm = (v: unknown): v is CharmId => (CHARM_IDS as readonly unknown[]).includes(v);
const isDistinct = (list: readonly unknown[]): boolean => new Set(list).size === list.length;

/** The numbers of a state and what they may be in any phase. */
const RANGES: Readonly<Record<string, readonly [min: number, max: number]>> = {
  rev: [0, MAX_REV],
  stake: [1, 8],
  pool: [0, DAILY_POOL],
  round: [1, ROUNDS],
  cleared: [0, ROUNDS],
  again: [0, MAX_HANDS + MAX_SWAPS],
  hands: [0, MAX_HANDS],
  swaps: [0, MAX_SWAPS],
  score: [0, MAX_POINTS],
  streak: [0, MAX_STREAK],
  eggs: [0, ROUNDS],
  money: [0, MAX_MONEY],
  bestHand: [0, MAX_POINTS],
};

function numbers(v: Record<string, unknown>): Record<string, number> | null {
  const own: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    const n = v[key];
    if (!isInt(n, min, max)) return null;
    own[key] = n;
  }
  return own;
}

/** A copy of a list with only good items, or null. */
function listOf<T>(
  v: unknown,
  item: (one: unknown) => one is T,
  min: number,
  max: number,
): T[] | null {
  if (!Array.isArray(v) || v.length < min || v.length > max) return null;
  const list: unknown[] = v;
  return list.every(item) ? [...list] : null;
}

function shopOf(v: unknown): Shop | null {
  if (!isRecord(v)) return null;
  const { roll, evolved, released } = v;
  const cards = listOf(v['cards'], (c) => c === null || isSpecies(c), SHOP_CARDS, SHOP_CARDS);
  const charms = listOf(v['charms'], (c) => c === null || isCharm(c), 0, SHOP_CHARMS);
  if (!isInt(roll, 0, MAX_ROLL) || !cards || !charms) return null;
  if (typeof evolved !== 'boolean' || typeof released !== 'boolean') return null;
  return { roll, cards, charms, evolved, released };
}

/** Undefined = damaged, for null is a good value. */
function lastOf(v: unknown): PokerState['last'] | undefined {
  if (v === null) return null;
  if (!isRecord(v)) return undefined;
  const { points } = v;
  const ids = listOf(v['ids'], isSpecies, 1, MAX_PLAY);
  return ids && isInt(points, 0, MAX_POINTS) ? { ids, points } : undefined;
}

export function parsePokerState(raw: unknown): PokerState | null {
  if (!isRecord(raw) || raw['gen'] !== 1) return null;
  const { deckId, phase, won, quit, prev, book } = raw;
  const own = numbers(raw);
  const deck = listOf(raw['deck'], isSpecies, MIN_DECK, MAX_DECK);
  const draw = listOf(raw['draw'], isSlot, 0, MAX_DECK);
  const hand = listOf(raw['hand'], isSlot, 0, HAND_SIZE);
  const used = listOf(raw['used'], isSlot, 0, MAX_DECK);
  const charms = listOf(raw['charms'], isCharm, 0, MAX_CHARMS);
  const shop = shopOf(raw['shop']);
  const last = lastOf(raw['last']);
  if (!own || !deck || !draw || !hand || !used || !charms || last === undefined) return null;
  if (!shop && raw['shop'] !== null) return null;
  if (!(DECK_IDS as readonly unknown[]).includes(deckId)) return null;
  if (phase !== 'play' && phase !== 'shop' && phase !== 'end') return null;
  if (typeof won !== 'boolean' || typeof quit !== 'boolean') return null;
  if (prev !== null && !(FEATURES as readonly unknown[]).includes(prev)) return null;
  if (!isBook(book)) return null;
  const state = {
    ...own,
    gen: 1,
    deckId,
    phase,
    won,
    quit,
    deck,
    draw,
    hand,
    used,
    prev,
    charms,
    shop,
    last,
    book,
  } as unknown as PokerState;
  return fits(state) ? state : null;
}

/** Whether every card of the deck is in exactly one place. */
function holdsDeck({ deck, draw, hand, used }: PokerState): boolean {
  const slots = [...draw, ...hand, ...used];
  return (
    slots.length === deck.length && isDistinct(slots) && slots.every((slot) => slot < deck.length)
  );
}

const holdsNothing = ({ draw, hand, used }: PokerState): boolean =>
  draw.length + hand.length + used.length === 0;

/** What the rules never produce would leave the player without a button that works. */
function fits(s: PokerState): boolean {
  if (s.eggs > s.cleared) return false;
  // A hand or a swap needs one new pile at most, so this still holds after every further one.
  if (s.again + s.hands + s.swaps > MAX_HANDS + MAX_SWAPS) return false;
  if ((s.prev === null) !== (s.streak === 0)) return false;
  if ((s.shop === null) !== (s.phase !== 'shop')) return false;
  // Buying a charm twice would make a run that does not load again.
  if (!isDistinct([...s.charms, ...(s.shop?.charms ?? []).filter((id) => id !== null)]))
    return false;
  if (s.phase === 'end') return fitsEnd(s);
  if (s.won || s.quit) return false;
  if (s.phase === 'play')
    return s.cleared === s.round - 1 && s.hand.length === HAND_SIZE && s.hands > 0 && holdsDeck(s);
  const idle = s.hands + s.swaps + s.score + s.streak === 0;
  return s.cleared === s.round && s.round < ROUNDS && idle && holdsNothing(s);
}

function fitsEnd(s: PokerState): boolean {
  const { won, quit, round, cleared, hand } = s;
  if (won && quit) return false;
  // Given up in the shop: the next round was never dealt.
  if (quit && cleared === round) return round < ROUNDS && holdsNothing(s);
  if (cleared !== (won ? ROUNDS : round - 1) || (won && round !== ROUNDS)) return false;
  // The last hand of a round is not filled up again.
  const left = quit
    ? hand.length === HAND_SIZE
    : hand.length < HAND_SIZE && hand.length >= HAND_SIZE - MAX_PLAY;
  return left && holdsDeck(s);
}
