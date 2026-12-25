/**
 * The three cards after a fight (`docs/rift-contract.md`, section 6). They follow from the state of
 * the run and its seed alone, so they are never saved: a reload shows the same cards, and whoever
 * makes the same choices with the same seed gets the same offers.
 */
import { SeededRng } from '../../core/utils/rng';
import { BOON_IDS, familyOf } from './boons';
import { ITEM_CAP, ITEM_IDS } from './items';
import { kitOf } from './kit';
import { zoneOf } from './rooms';
import { maxHpOf } from './run-hero';
import type { BoonId, Build, FamilyId, ItemId, Kit, Offer, RiftState } from './types';

type BoonOffer = Extract<Offer, { t: 'boon' }>;
export type Offers = readonly [Offer, Offer, Offer];

/** Below this percentage of your maximum HP the third card heals. */
export const HURT_PCT = 40;
/** What it gives back, percent of the maximum. */
export const HEAL_PCT = 25;
/**
 * Heals for places that nothing else is left for: all boons of the run at ★2 and four items. No run
 * is long enough for that, but there must always be three different cards.
 */
const LAST_RESORT = [HEAL_PCT, 20, 15] as const;

/**
 * What is in the bag of a new player. These four help every Pokémon at once and have no catch. The
 * camp sells the others in pairs: Life Orb and Shell Bell, Scope Lens and Metronome.
 */
export const START_ITEMS: readonly ItemId[] = [
  'leftovers',
  'focus-sash',
  'quick-claw',
  'wide-lens',
];

/** Sparks for more new offers than this do not exist; a damaged state must not run for ever. */
const REROLLS_MOST = 50;

/* ------------------------------------------------------------- what can come */

/** The last room of a zone. No offer follows the last boss, because the run is over. */
function isAfterBoss(room: number): boolean {
  return zoneOf(room + 1) > zoneOf(room);
}

/** The problems that three boons live on. */
type Cause = 'burn' | 'slow' | 'push';
const NEEDS: Readonly<Partial<Record<BoonId, Cause>>> = {
  'fire-passive': 'burn',
  'ice-passive': 'slow',
  'water-passive': 'push',
};

/** Boons that cause them, by themselves or through the type of their attack. */
const CAUSED_BY_BOONS: Readonly<Record<Cause, readonly BoonId[]>> = {
  burn: ['fire-first', 'fire-others', 'fire-dodge'],
  slow: [
    'ice-first',
    'ice-others',
    'ice-dodge',
    'grass-others',
    'grass-dodge',
    'electric-dodge',
    'rock-others',
  ],
  push: ['water-first', 'water-dodge'],
};

/** Types whose damaging moves cause them, and status problems of moves. */
const CAUSED_BY_MOVES: Readonly<Record<Cause, readonly string[]>> = {
  burn: ['fire', 'burn'],
  slow: ['ice', 'grass', 'ground', 'paralysis', 'freeze', 'sleep'],
  push: ['water'],
};

/** More damage to burning, slowed or pushed foes is worth nothing to whoever has none of them. */
function canWork(id: BoonId, kit: Kit | null, build: Build): boolean {
  const cause = NEEDS[id];
  if (!cause) return true;
  const causes = CAUSED_BY_MOVES[cause];
  return (
    build.boons.some((boon) => CAUSED_BY_BOONS[cause].includes(boon.id)) ||
    !!kit?.moves.some(
      ({ type, power, ailment }) =>
        (power > 0 && causes.includes(type)) || (!!ailment && causes.includes(ailment.id)),
    )
  );
}

/**
 * Every boon that may be offered now, with the rank it would come with: ★1 when it is new, ★2 when
 * you have it or have just beaten a boss. One that is at ★2 already does not come again.
 */
export function possibleBoons(
  s: Pick<RiftState, 'build' | 'room' | 'species'>,
  families: readonly FamilyId[],
): readonly BoonOffer[] {
  const kit = kitOf(s.species);
  const ranks = new Map(s.build.boons.map(({ id, rank }) => [id, rank]));
  const best = isAfterBoss(s.room);
  return BOON_IDS.filter(
    (id) => families.includes(familyOf(id)) && ranks.get(id) !== 2 && canWork(id, kit, s.build),
  ).map((id) => ({ t: 'boon', id, rank: best || ranks.has(id) ? 2 : 1 }));
}

/** Items you know and do not hold; none once your hands are full. */
export function possibleItems({
  build,
  perks,
}: Pick<RiftState, 'build' | 'perks'>): readonly Offer[] {
  if (build.items.length >= ITEM_CAP) return [];
  return ITEM_IDS.filter(
    (id) => !build.items.includes(id) && (START_ITEMS.includes(id) || perks.items.includes(id)),
  ).map((id) => ({ t: 'item', id }));
}

/** Of the maximum that the next room starts with. */
function isHurt(s: RiftState): boolean {
  return !!kitOf(s.species) && s.hp * 100 < maxHpOf(s) * HURT_PCT;
}

/* --------------------------------------------------------------- the cards */

/** What makes two cards the same card. */
const keyOf = (offer: Offer): string => (offer.t === 'heal' ? `heal ${offer.pct}` : offer.id);

/**
 * One boon of a family you own, one of another family, one item. Each place has a list of wishes,
 * and the first that can be met without a card of this offer or of `before` wins; when nothing new
 * is left, cards of `before` may come again. `heal` takes the third place from the start.
 */
function deal(
  rng: SeededRng,
  { build }: Pick<RiftState, 'build'>,
  boons: readonly BoonOffer[],
  items: readonly Offer[],
  before: ReadonlySet<string>,
  heal: Offer | null,
): Offers {
  const taken = new Set<string>();
  const draw = (...wishes: readonly (readonly Offer[])[]): Offer => {
    for (const old of [before, null]) {
      for (const wish of wishes) {
        const left = wish.filter((card) => !taken.has(keyOf(card)) && !old?.has(keyOf(card)));
        if (left.length > 0) return take(rng.pick(left));
      }
    }
    const pct = LAST_RESORT.find((one) => !taken.has(keyOf({ t: 'heal', pct: one })));
    return take({ t: 'heal', pct: pct ?? HEAL_PCT });
  };
  const take = (card: Offer): Offer => {
    taken.add(keyOf(card));
    return card;
  };

  // First of all, so that no last resort can take its place: whoever is hurt always finds the heal.
  if (heal) take(heal);
  const owned = new Set(build.boons.map(({ id }) => familyOf(id)));
  const first = draw(
    boons.filter(({ id }) => owned.has(familyOf(id))),
    boons,
    items,
  );
  const second = draw(
    boons.filter(({ id }) => first.t !== 'boon' || familyOf(id) !== familyOf(first.id)),
    boons,
    items,
  );
  return [first, second, heal ?? draw(items, boons)];
}

/** Lays out cards, and as many new ones as were asked for, each time without the cards before. */
function layOut(
  s: RiftState,
  families: readonly FamilyId[],
  stream: string,
  heal: Offer | null,
): Offers {
  const rng = new SeededRng(stream);
  const boons = possibleBoons(s, families);
  const items = possibleItems(s);
  let offer = deal(rng, s, boons, items, new Set(), heal);
  for (let n = 0; n < Math.min(s.rerolled, REROLLS_MOST); n++) {
    offer = deal(rng, s, boons, items, new Set(offer.map(keyOf)), heal);
  }
  return offer;
}

/**
 * The offer for this state. `families` are the four of the run. A new offer (`s.rerolled`) has other
 * cards than the one before it, apart from the heal of the hurt.
 */
export function rollOffer(s: RiftState, families: readonly FamilyId[], seed: string): Offers {
  const heal: Offer | null = isHurt(s) ? { t: 'heal', pct: HEAL_PCT } : null;
  return layOut(s, families, `${seed}:offers:${s.room}`, heal);
}

/**
 * The cards of the trader: boons and items, whatever your HP, because the heal has a place and a
 * price of its own there. Only when no three of them are left does a last resort fill the gap.
 */
export function rollShop(s: RiftState, families: readonly FamilyId[], seed: string): Offers {
  return layOut(s, families, `${seed}:shop:${s.room}`, null);
}

/* ------------------------------------------------------------- taking a card */

/**
 * The build with this card. A card does what is written on it and no more: a boon gets the rank of
 * the card unless it has a better one, an item needs a free place. A card that changes nothing, like
 * every heal, gives back the same object; the HP belong to the run.
 */
export function applyOffer(build: Build, offer: Offer): Build {
  switch (offer.t) {
    case 'heal':
      return build;
    case 'item':
      if (build.items.length >= ITEM_CAP || build.items.includes(offer.id)) return build;
      return { ...build, items: [...build.items, offer.id] };
    case 'boon': {
      const { id, rank } = offer;
      const old = build.boons.find((boon) => boon.id === id);
      if (!old) return { ...build, boons: [...build.boons, { id, rank }] };
      if (old.rank >= rank) return build;
      return { ...build, boons: build.boons.map((boon) => (boon === old ? { id, rank } : boon)) };
    }
  }
}
