/**
 * The collector's book: everything there is in Rift Hunter, and what of it you have met. Only the
 * book reads this file. It changes nothing; `bank.ts` writes down what you meet.
 */
import { BOON_PARTS, FAMILIES } from './boons';
import { BOSSES, FOES, KITS } from './data/kits';
import { ITEM_IDS } from './items';
import { ROOMS_PER_ZONE } from './map';
import type { RiftMeta } from './meta';
import { START_ITEMS } from './offers';
import { heroesOf, perksOf } from './perks';
import type { ArchetypeId, BoonId, BossId, FamilyId, ItemId, RoomSpec } from './types';

export interface Entry<T> {
  readonly id: T;
  readonly seen: boolean;
}

/** Whoever lives in the rift; the slug names it. */
export interface Dweller<T> extends Entry<T> {
  readonly species: number;
}

export interface FoeEntry extends Dweller<string> {
  readonly kind: ArchetypeId;
}

export interface FamilyPage {
  readonly family: FamilyId;
  readonly boons: readonly Entry<BoonId>[];
}

export interface ItemEntry extends Entry<ItemId> {
  /** It can lie among the cards of a free run: known from the start, or bought in the camp. */
  readonly open: boolean;
}

export interface ZonePage {
  readonly zone: RoomSpec['zone'];
  /** Its first and its last room, 1 to 15; the last one is that of the boss. */
  readonly from: number;
  readonly to: number;
  readonly foes: readonly FoeEntry[];
  readonly boss: Dweller<BossId>;
}

export interface HeroEntry {
  readonly species: number;
  readonly won: boolean;
  /** Yours for free runs. The Daily Run lends you others too. */
  readonly own: boolean;
}

export interface RiftBook {
  readonly families: readonly FamilyPage[];
  readonly items: readonly ItemEntry[];
  readonly zones: readonly ZonePage[];
  readonly heroes: readonly HeroEntry[];
}

export function bookOf({ seen, won, camp }: Pick<RiftMeta, 'seen' | 'won' | 'camp'>): RiftBook {
  const own = heroesOf(camp);
  const isOpen = (id: ItemId) => START_ITEMS.includes(id) || perksOf(camp).items.includes(id);
  return {
    families: FAMILIES.map((family) => ({
      family,
      boons: BOON_PARTS.map((part): Entry<BoonId> => {
        const id: BoonId = `${family}-${part}`;
        return { id, seen: seen.boons.includes(id) };
      }),
    })),
    items: ITEM_IDS.map((id) => ({ id, seen: seen.items.includes(id), open: isOpen(id) })),
    zones: BOSSES.map(({ zone, slug, species }) => ({
      zone,
      from: zone * ROOMS_PER_ZONE + 1,
      to: (zone + 1) * ROOMS_PER_ZONE,
      foes: FOES.filter((foe) => foe.zone === zone).map((foe) => ({
        id: foe.slug,
        species: foe.species,
        kind: foe.kind,
        seen: seen.foes.includes(foe.species),
      })),
      boss: { id: slug, species, seen: seen.bosses.includes(slug) },
    })),
    heroes: KITS.map(({ species }) => ({
      species,
      won: won.includes(species),
      own: own.includes(species),
    })),
  };
}

/** How many of them you have met. */
export const seenIn = (entries: readonly Entry<unknown>[]): number =>
  entries.filter(({ seen }) => seen).length;

/** All that can be met, so everything but the wins. */
export function everythingIn({ families, items, zones }: RiftBook): readonly Entry<unknown>[] {
  return [
    ...families.flatMap(({ boons }) => boons),
    ...items,
    ...zones.flatMap(({ foes, boss }) => [...foes, boss]),
  ];
}
