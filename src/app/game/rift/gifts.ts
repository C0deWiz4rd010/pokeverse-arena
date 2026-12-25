/**
 * What your boons, sets and items are worth, as one row of whole numbers: 0 = you do not have it.
 * The rules ask for them at every hit, and looking a name up in `Mods` each time would cost more
 * than the hit. What only changes a percentage of {@link Mods} is added up in `mods.ts`.
 *
 * "Gift" is the word for all three of them in this folder.
 */
import { BOON_IDS, FAMILIES, SET_VALUES, boonValue, partOf } from './boons';
import { ITEM_IDS, ITEM_VALUES } from './items';
import type { BoonId, FamilyId, ItemId, Mods } from './types';

export type SetId = `${FamilyId}${2 | 4}`;
export type GiftId = BoonId | SetId | ItemId;

const SET_IDS: readonly SetId[] = FAMILIES.flatMap((family): SetId[] => [
  `${family}2`,
  `${family}4`,
]);

export const GIFT_IDS: readonly GiftId[] = [...BOON_IDS, ...SET_IDS, ...ITEM_IDS];

/** Place of each of them in the row: `w.gift[GIFT.fire2]`. */
export const GIFT = Object.fromEntries(GIFT_IDS.map((id, i) => [id, i])) as Readonly<
  Record<GiftId, number>
>;

/** Boons that hold foes up: they slow, push, chill or stun. */
export const HOLDING: readonly BoonId[] = [
  'electric-dodge',
  'ice-first',
  'ice-others',
  'water-first',
  'grass-others',
  'rock-others',
];
/** One more place in the row: 1 if you have one of them, see `runAttackTimers`. */
export const HOLDS = GIFT_IDS.length;
/** The last place: 1 if a dodge does something for you, see `dodgeGifts`. */
export const DODGES = HOLDS + 1;
const DODGING = BOON_IDS.filter((id) => partOf(id) === 'dodge');

/** The row for a build; it never changes while a room is played. */
export function giftsOf({ boons, sets, items }: Mods): Int32Array {
  const row = new Int32Array(GIFT_IDS.length + 2);
  for (const id of BOON_IDS) row[GIFT[id]] = boons[id] ? boonValue(id, boons[id]) : 0;
  for (const family of FAMILIES) {
    const size = sets[family] ?? 0;
    if (size >= 2) row[GIFT[`${family}2`]] = SET_VALUES[`${family}2`];
    if (size >= 4) row[GIFT[`${family}4`]] = SET_VALUES[`${family}4`];
  }
  for (const id of items) row[GIFT[id]] = ITEM_VALUES[id];
  if (HOLDING.some((id) => boons[id])) row[HOLDS] = 1;
  if (DODGING.some((id) => boons[id])) row[DODGES] = 1;
  return row;
}
