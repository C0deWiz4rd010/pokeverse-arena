/**
 * The camp, where Rift shards are spent (`docs/rift-contract.md`, section 12): what is for sale, why
 * something cannot be bought now, and the purchase itself. 23 things for 840 shards, each once, so
 * there is an end to it. Nothing here ever becomes coins, and nothing is bought with coins.
 */
import { CAMP_HEROES, PACKS, type RiftCamp, type RiftMeta } from './meta';

export type Comfort = 'hp' | 'rerolls' | 'sparks';

export interface CampItem {
  readonly kind: 'hero' | 'pack' | Comfort;
  /** Dex number of the Pokémon, number of the pack, or level of the comfort. */
  readonly n: number;
  readonly price: number;
}

export const COMFORTS: readonly Comfort[] = ['hp', 'rerolls', 'sparks'];
/** Of level 1, 2 and 3. */
const COMFORT_PRICES = [20, 40, 60] as const;

/** Everything there is, each level of a comfort for itself. */
export const CAMP_ITEMS: readonly CampItem[] = [
  ...COMFORTS.flatMap((kind) => COMFORT_PRICES.map((price, i) => ({ kind, n: i + 1, price }))),
  ...PACKS.map((n) => ({ kind: 'pack', n, price: 60 }) as const),
  ...CAMP_HEROES.map((n) => ({ kind: 'hero', n, price: 30 }) as const),
];

/** Why something cannot be bought: it is yours, a lower level comes first, or shards are missing. */
export type Refusal = 'owned' | 'order' | 'shards';

export function hasItem(camp: RiftCamp, { kind, n }: CampItem): boolean {
  if (kind === 'hero') return camp.heroes.includes(n);
  if (kind === 'pack') return camp.packs.includes(n);
  return camp[kind] >= n;
}

/** Null = it can be bought now. */
export function refusalOf({ camp, shards }: RiftMeta, item: CampItem): Refusal | null {
  const { kind, n, price } = item;
  if (hasItem(camp, item)) return 'owned';
  if (kind !== 'hero' && kind !== 'pack' && camp[kind] < n - 1) return 'order';
  return shards < price ? 'shards' : null;
}

/** What the shards are enough for now. */
export const affordable = (meta: RiftMeta): readonly CampItem[] =>
  CAMP_ITEMS.filter((item) => refusalOf(meta, item) === null);

/** The price goes and the thing comes, in one new value; or nothing changes, and it says why. */
export function buyItem(meta: RiftMeta, item: CampItem): RiftMeta | Refusal {
  const refusal = refusalOf(meta, item);
  if (refusal) return refusal;
  return { ...meta, shards: meta.shards - item.price, camp: withItem(meta.camp, item) };
}

function withItem(camp: RiftCamp, { kind, n }: CampItem): RiftCamp {
  // In the order of the lists, as a reload brings them back.
  const add = (known: readonly number[], own: readonly number[]): readonly number[] =>
    known.filter((one) => one === n || own.includes(one));
  if (kind === 'hero') return { ...camp, heroes: add(CAMP_HEROES, camp.heroes) };
  if (kind === 'pack') return { ...camp, packs: add(PACKS, camp.packs) };
  return { ...camp, [kind]: n };
}
