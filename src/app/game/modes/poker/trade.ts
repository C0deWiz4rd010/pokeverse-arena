/** What a player can do in the shop. Null = not possible, so nothing changes. */
import type { Trait } from '../../../core/api/trait-index';
import { baseChips } from './score';
import {
  cardPrice,
  charmPrice,
  charmValue,
  evolutionsOf,
  evolvePrice,
  offers,
  rerollPrice,
} from './shop';
import { MAX_CHARMS, MAX_DECK, MAX_MONEY, MAX_ROLL, MIN_DECK } from './state';
import { STAKES } from './targets';
import type { PokerAction, PokerState, Shop } from './types';

/** Cards that one release takes out of the deck. */
const MAX_RELEASE = 2;

/** The list with another value at one place. */
const put = <T>(list: readonly T[], i: number, value: T): T[] =>
  list.map((old, at) => (at === i ? value : old));

/** Take the price and give what it buys, if there are enough Marks. */
const pay = (s: PokerState, price: number, change: Partial<PokerState>): PokerState | null =>
  price > s.money ? null : { ...s, ...change, money: Math.min(MAX_MONEY, s.money - price) };

function buyCard(s: PokerState, shop: Shop, i: number, traits: readonly Trait[]) {
  const id = shop.cards[i];
  if (id === undefined || id === null || s.deck.length >= MAX_DECK) return null;
  return pay(s, cardPrice(baseChips(traits[id - 1]!)), {
    deck: [...s.deck, id],
    shop: { ...shop, cards: put(shop.cards, i, null) },
  });
}

/** `over` names the charm that makes room, needed only when there is none. */
function buyCharm(s: PokerState, shop: Shop, i: number, over: number | null) {
  const id = shop.charms[i];
  if (!id || s.charms.length >= MAX_CHARMS !== (over !== null)) return null;
  const old = over === null ? null : s.charms[over];
  if (old === undefined) return null;
  // The old charm helps to pay, just as if it had been sold first.
  const price = charmPrice(id, s.stake) - (old ? charmValue(old, s.stake) : 0);
  return pay(s, price, {
    charms: [...s.charms.filter((charm) => charm !== old), id],
    shop: { ...shop, charms: put(shop.charms, i, null) },
  });
}

function sell(s: PokerState, i: number) {
  const id = s.charms[i];
  if (!id) return null;
  return pay(s, -charmValue(id, s.stake), { charms: s.charms.filter((charm) => charm !== id) });
}

function evolve(s: PokerState, shop: Shop, slot: number, to: number, traits: readonly Trait[]) {
  const id = s.deck[slot];
  if (shop.evolved || id === undefined) return null;
  if (!evolutionsOf(id, traits).some((mon) => mon.id === to)) return null;
  return pay(s, evolvePrice(s.charms), {
    deck: put(s.deck, slot, to),
    shop: { ...shop, evolved: true },
  });
}

function release(s: PokerState, shop: Shop, slots: readonly number[]) {
  const away = new Set(slots);
  if (shop.released || !slots.length || slots.length > MAX_RELEASE) return null;
  if (away.size < slots.length || slots.some((slot) => s.deck[slot] === undefined)) return null;
  if (s.deck.length - slots.length < MIN_DECK) return null;
  return pay(s, STAKES[s.stake - 1]!.release, {
    deck: s.deck.filter((_, slot) => !away.has(slot)),
    shop: { ...shop, released: true },
  });
}

function reroll(s: PokerState, shop: Shop, seed: string, traits: readonly Trait[]) {
  const { roll, evolved, released } = shop;
  if (roll >= MAX_ROLL || rerollPrice(roll) > s.money) return null;
  return pay(s, rerollPrice(roll), {
    shop: { ...offers(seed, s, roll + 1, traits), evolved, released },
  });
}

/** One action in the shop. */
export function trade(
  s: PokerState,
  shop: Shop,
  action: PokerAction,
  seed: string,
  traits: readonly Trait[],
): PokerState | null {
  switch (action.t) {
    case 'card':
      return buyCard(s, shop, action.i, traits);
    case 'charm':
      return buyCharm(s, shop, action.i, action.over);
    case 'sell':
      return sell(s, action.i);
    case 'evolve':
      return evolve(s, shop, action.slot, action.to, traits);
    case 'release':
      return release(s, shop, action.slots);
    case 'reroll':
      return reroll(s, shop, seed, traits);
    default:
      return null;
  }
}
