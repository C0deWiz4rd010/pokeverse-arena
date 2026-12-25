/** What the shop offers and what everything costs (`docs/poker-contract.md`, section 2.4). */
import type { Trait } from '../../../core/api/trait-index';
import { streamRng } from '../../../core/utils/rng';
import { familyOf } from '../species';
import { slugsOf } from '../trait-words';
import { BOSS_EVERY, awake } from './bosses';
import { charmOf, openCharms, type Rarity } from './charms';
import { focusOf } from './deck';
import { STAKES } from './targets';
import { FEATURES, type BossId, type CharmId, type PokerState, type Shop } from './types';

type Focus = ReturnType<typeof focusOf>;

const ROUND_PAY = 3;
const EVOLVE_PRICE = 3;
const FIRST_REROLL = 2;
const CHARM_OFFERS = 2;

const CHARM_PRICE: Readonly<Record<Rarity, number>> = { common: 4, uncommon: 6, rare: 8 };
/** How often a charm comes first, compared with the others. */
const CHARM_WEIGHT: Readonly<Record<Rarity, number>> = { common: 3, uncommon: 2, rare: 1 };

/** The strongest species on offer after each three rounds, by the sum of their stats. */
const STRONGEST: readonly number[] = [450, 480, 520, 560, Infinity];
/** From here on also legendary and mythical ones. */
const LEGENDS_FROM = 3;

const statSum = (mon: Trait): number => mon.stats.reduce((sum, n) => sum + n, 0);

/** The price of a card with so many chips of its own. */
export const cardPrice = (chips: number): number =>
  chips <= 40 ? 2 : chips <= 48 ? 3 : chips <= 55 ? 4 : 6;

export function charmPrice(id: CharmId, stake: number): number {
  const { rarity } = charmOf(id);
  return CHARM_PRICE[rarity] + (rarity === 'common' ? 0 : STAKES[stake - 1]!.dearer);
}

/** What the shop pays for a charm, sold or replaced. */
export const charmValue = (id: CharmId, stake: number): number =>
  Math.floor(charmPrice(id, stake) / 2);

/** The Exp. Share works in every shop: a boss puts a charm to sleep only for his round. */
export const evolvePrice = (charms: readonly CharmId[]): number =>
  charms.includes('exp-share') ? charmOf('exp-share').n : EVOLVE_PRICE;

/** New offers cost more every time, until the next shop. */
export const rerollPrice = (roll: number): number => FIRST_REROLL + roll;

/** What a species can become in one step; empty = fully grown. */
export const evolutionsOf = (id: number, traits: readonly Trait[]): readonly Trait[] =>
  familyOf(traits, id).filter((mon) => mon.evolvesFrom === id);

/** The Marks for the round just won, with the hands and swaps that are left. */
export function income(state: PokerState, boss: BossId | null): number {
  const { hands, swaps, charms, stake } = state;
  const coin = awake(charms, boss).includes('amulet-coin') ? charmOf('amulet-coin').n : 0;
  return ROUND_PAY + hands + swaps + (boss ? STAKES[stake - 1]!.bossPay : 0) + coin;
}

/** How many of the focus words of a deck a card has, 0 to 4. */
export const focusHits = (mon: Trait, focus: Focus): number =>
  // The focus holds only words that make combos, so nothing else has to be left out here.
  FEATURES.reduce((hits, feature) => {
    const word = focus[feature];
    return word !== null && slugsOf(mon, feature).includes(word) ? hits + 1 : hits;
  }, 0);

/** Species for sale: they fit the deck, fit a little, and anything. */
function cardOffers(
  seed: string,
  { deck, round }: PokerState,
  roll: number,
  traits: readonly Trait[],
): number[] {
  const rng = streamRng(seed, 'shop', `${round}.${roll}`);
  const stage = Math.floor((round - 1) / BOSS_EVERY);
  const focus = focusOf(deck, traits);
  const seen: Focus = { ...focus, shape: null, egg: null };
  const fits: readonly ((mon: Trait) => boolean)[] = [
    (mon) => focusHits(mon, focus) >= 2,
    (mon) => focusHits(mon, seen) >= 1,
    () => true,
  ];
  let pool = traits.filter((mon) => {
    const sum = statSum(mon);
    if (sum < 250 + 20 * stage || sum > STRONGEST[stage]!) return false;
    return stage >= LEGENDS_FROM || !(mon.legendary || mon.mythical);
  });
  return fits.map((fit) => {
    const fitting = pool.filter(fit);
    const { id } = rng.pick(fitting.length ? fitting : pool);
    pool = pool.filter((mon) => mon.id !== id);
    return id;
  });
}

/**
 * All `open` charms in the order in which this roll offers them. Drawn whole, so the charms a player
 * owns change only which ones are skipped, never the order of the others.
 */
export function charmOrder(
  seed: string,
  round: number,
  roll: number,
  open: readonly CharmId[],
): CharmId[] {
  const rng = streamRng(seed, 'charms', `${round}.${roll}`);
  const weightOf = (id: CharmId): number => CHARM_WEIGHT[charmOf(id).rarity];
  const left = [...open];
  const order: CharmId[] = [];
  while (left.length) {
    let x = rng.int(
      1,
      left.reduce((sum, id) => sum + weightOf(id), 0),
    );
    const i = left.findIndex((id) => (x -= weightOf(id)) <= 0);
    order.push(...left.splice(i, 1));
  }
  return order;
}

/** The offers of the `roll`-th look (from 0) into the shop after the round just won. */
export const offers = (
  seed: string,
  state: PokerState,
  roll: number,
  traits: readonly Trait[],
): Shop => ({
  roll,
  cards: cardOffers(seed, state, roll, traits),
  charms: charmOrder(seed, state.round, roll, openCharms(state.pool))
    .filter((id) => !state.charms.includes(id))
    .slice(0, CHARM_OFFERS),
  evolved: false,
  released: false,
});
