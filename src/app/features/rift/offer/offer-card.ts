/** One card of an offer for the player who looks at it: the text, and what it means for their build. */
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { familyOf } from '../../../game/rift/boons';
import { ITEM_CAP } from '../../../game/rift/items';
import type { BoonId, Build, FamilyId, Offer } from '../../../game/rift/types';
import { offerText, setText, type OfferText } from './offer-text';

/** How far the set of a family is once the card is taken. */
export interface SetView {
  /** Different boons of the family by then, and how many the next step needs. */
  readonly have: number;
  readonly goal: 2 | 4;
  /** `new`: this card completes it. `have`: it was complete before. `open`: some are missing. */
  readonly step: 'open' | 'new' | 'have';
  readonly text: I18nText;
}

export interface OfferCard extends OfferText {
  readonly kind: Offer['t'];
  readonly family: FamilyId | null;
  /** Said in words, because a star alone does not tell a new boon from a better one. */
  readonly rank: I18nText | null;
  readonly set: SetView | null;
  /** The place an item takes: they are few, and it cannot be given back. */
  readonly place: I18nText | null;
}

function setView(id: BoonId, { boons }: Build): SetView {
  const family = familyOf(id);
  const owned = new Set(boons.map((boon) => boon.id).filter((one) => familyOf(one) === family));
  const isNew = !owned.has(id);
  const have = owned.size + (isNew ? 1 : 0);
  // A better rank completes nothing, so it looks ahead to the next step.
  const goal = have < 2 || (have === 2 && isNew) ? 2 : 4;
  const step = have < goal ? 'open' : isNew ? 'new' : 'have';
  const effect = setText(family, goal);
  const text = {
    open: tr('With {0} from this family: {1}', [goal, effect]),
    new: tr('Set complete: {0}', [effect]),
    have: tr('Your set: {0}', [effect]),
  }[step];
  return { have, goal, step, text };
}

export function offerCard(offer: Offer, build: Build): OfferCard {
  const isBoon = offer.t === 'boon';
  const isBetter = isBoon && build.boons.some(({ id }) => id === offer.id);
  return {
    ...offerText(offer),
    kind: offer.t,
    family: isBoon ? familyOf(offer.id) : null,
    rank:
      isBoon && offer.rank === 2
        ? tr(isBetter ? 'Better: rank {0}' : 'Rank {0}', [offer.rank])
        : null,
    set: isBoon ? setView(offer.id, build) : null,
    place:
      offer.t === 'item'
        ? tr('Item {0} of {1}', [Math.min(build.items.length + 1, ITEM_CAP), ITEM_CAP])
        : null,
  };
}
