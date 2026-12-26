/** Why a button does nothing now. It stays where it is, keeps the focus and says so. */
import type { I18nService } from '../../core/i18n/i18n.service';
import type { Trait } from '../../core/api/trait-index';
import { bossAt } from '../../game/modes/poker/bosses';
import { swapSizeOf } from '../../game/modes/poker/deck';
import { baseChips } from '../../game/modes/poker/score';
import {
  cardPrice,
  charmPrice,
  charmValue,
  evolutionsOf,
  evolvePrice,
  rerollPrice,
} from '../../game/modes/poker/shop';
import { MAX_CHARMS, MAX_DECK, MAX_PLAY, MIN_DECK } from '../../game/modes/poker/state';
import { STAKES } from '../../game/modes/poker/targets';
import type { PokerState } from '../../game/modes/poker/types';

type Words = Pick<I18nService, 't' | 'plural'>;

/** A service of the shop or one of its offers. */
export type ShopItem =
  | { readonly t: 'card' | 'charm'; readonly i: number }
  | { readonly t: 'evolve' | 'release' | 'reroll' };

/** Names the place in the shop where a message belongs. */
export const placeOf = (item: ShopItem): string => ('i' in item ? `${item.t}-${item.i}` : item.t);

export function againstMore(i18n: Words, picked: number): string | null {
  return picked >= MAX_PLAY ? i18n.t('A hand has {0} cards at most.', [MAX_PLAY]) : null;
}

export function againstPlay(i18n: Words, picked: number): string | null {
  return picked ? null : i18n.t('First pick 1 to 5 cards, or tap the star.');
}

export function againstSwap(
  i18n: Words,
  state: PokerState,
  seed: string,
  picked: number,
): string | null {
  if (!state.swaps) return i18n.t('You have no swaps left in this round.');
  if (!picked) return i18n.t('First pick the cards you want to swap.');
  const most = swapSizeOf(state.charms, bossAt(seed, state.deckId, state.round));
  return picked > most ? i18n.t('You can swap up to {0} cards at once.', [most]) : null;
}

/** What an item costs; an exchanged charm pays a part itself, so its price is only an upper one. */
export function priceOf(state: PokerState, item: ShopItem, traits: readonly Trait[]): number {
  const { shop, stake, charms } = state;
  switch (item.t) {
    case 'card': {
      const id = shop?.cards[item.i];
      return id ? cardPrice(baseChips(traits[id - 1]!)) : 0;
    }
    case 'charm': {
      const id = shop?.charms[item.i];
      return id ? charmPrice(id, stake) : 0;
    }
    case 'evolve':
      return evolvePrice(charms);
    case 'release':
      return STAKES[stake - 1]!.release;
    case 'reroll':
      return rerollPrice(shop?.roll ?? 0);
  }
}

/** The Marks the best trade-in for a new charm would pay; 0 while there is a free place. */
const tradeIn = ({ charms, stake }: PokerState): number =>
  charms.length < MAX_CHARMS ? 0 : Math.max(...charms.map((id) => charmValue(id, stake)));

function tooDear(i18n: Words, price: number, money: number): string | null {
  if (price <= money) return null;
  return i18n.plural(
    price,
    'That costs {0} Mark, and you have {1}.',
    'That costs {0} Marks, and you have {1}.',
    [price, money],
  );
}

export function againstTrade(
  i18n: Words,
  state: PokerState,
  item: ShopItem,
  traits: readonly Trait[],
): string | null {
  const { shop, deck, money } = state;
  if (!shop) return null;
  const price = priceOf(state, item, traits);
  switch (item.t) {
    case 'card':
      if (shop.cards[item.i] === null) return i18n.t('This card is in your deck already.');
      if (deck.length >= MAX_DECK) return i18n.t('Your deck is full: {0} cards.', [MAX_DECK]);
      return tooDear(i18n, price, money);
    case 'charm':
      if (!shop.charms[item.i]) return i18n.t('You have bought this charm already.');
      return tooDear(i18n, price - tradeIn(state), money);
    case 'evolve':
      if (shop.evolved) return i18n.t('You can evolve only one card per shop.');
      if (!deck.some((id) => evolutionsOf(id, traits).length)) {
        return i18n.t('None of your cards can evolve any more.');
      }
      return tooDear(i18n, price, money);
    case 'release':
      if (shop.released) return i18n.t('You can release cards only once per shop.');
      if (deck.length <= MIN_DECK) {
        return i18n.t('At least {0} cards have to stay in your deck.', [MIN_DECK]);
      }
      return tooDear(i18n, price, money);
    case 'reroll':
      return tooDear(i18n, price, money);
  }
}
