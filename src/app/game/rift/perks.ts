/**
 * What the camp changes about a run: who can go, and with what. Apart from `camp.ts`, because every run
 * and the start page need this, and what is for sale only whoever goes there.
 */
import { FREE_HEROES, type RiftCamp } from './meta';
import type { ItemId, Perks } from './types';

/** The two items that each pack puts among the cards. */
export const PACK_ITEMS: Readonly<Record<number, readonly [ItemId, ItemId]>> = {
  1: ['life-orb', 'shell-bell'],
  2: ['scope-lens', 'metronome'],
};

/** The lowest price in the camp. */
export const FIRST_PRICE = 20;

/** How many of the 23 things are yours; every level of a comfort is one. */
export const ownedCount = ({ hp, rerolls, sparks, heroes, packs }: RiftCamp): number =>
  hp + rerolls + sparks + heroes.length + packs.length;

/** Who can go into the rift: the six free ones, then those from the camp. */
export const heroesOf = (camp: RiftCamp): readonly number[] => [...FREE_HEROES, ...camp.heroes];

/**
 * What a run gets from the camp. Asked once, when a run begins; from then on the run keeps its own.
 * The daily run has the same perks for everybody and does not ask.
 */
export function perksOf({ hp, rerolls, sparks, packs }: RiftCamp): Perks {
  return { hp, rerolls, sparks, items: packs.flatMap((n) => PACK_ITEMS[n] ?? []) };
}
