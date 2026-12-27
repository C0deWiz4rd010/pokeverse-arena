/** One card of an offer for the player who looks at it: the text, and what it means for their build. */
import { tr } from '../../../core/i18n/i18n-params';
import { typeColorVar } from '../../../core/ui/format';
import { familyOf } from '../../../game/rift/boons';
import { ITEM_CAP } from '../../../game/rift/items';
import { healOf, maxHpOf } from '../../../game/rift/run';
import type { BoonId, Build, Offer, RiftState } from '../../../game/rift/types';
import type { Face, SetView } from '../cards/face';
import { healText, offerText, setText } from './offer-text';

export interface OfferCard extends Face {
  /** Of its family, or of all items, or of healing. */
  readonly color: string;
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

/** A heal of `pct` percent, with everything that makes it more or less for you. */
export function healCard(state: RiftState, pct: number): OfferCard {
  const text = healText(healOf(state, pct), state.hp, maxHpOf(state));
  return { ...text, color: 'var(--success)' };
}

export function offerCard(offer: Offer, state: RiftState): OfferCard {
  if (offer.t === 'heal') return healCard(state, offer.pct);
  const { build } = state;
  const isBoon = offer.t === 'boon';
  const isBetter = isBoon && build.boons.some(({ id }) => id === offer.id);
  return {
    ...offerText(offer, state.risk),
    color: isBoon ? typeColorVar(familyOf(offer.id)) : 'var(--accent-2)',
    rank:
      isBoon && offer.rank === 2
        ? tr(isBetter ? 'Better: rank {0}' : 'Rank {0}', [offer.rank])
        : null,
    set: isBoon ? setView(offer.id, build) : null,
    place: isBoon
      ? null
      : tr('Item {0} of {1}', [Math.min(build.items.length + 1, ITEM_CAP), ITEM_CAP]),
  };
}
