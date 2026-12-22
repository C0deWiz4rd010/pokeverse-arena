/**
 * The Poké Mart: stock that grows with the badges, buying in quantities and selling at half price.
 * Pure; callers store the returned save.
 */
import { ITEMS, ITEM_ORDER } from './items-catalog';
import type { ItemId, RpgSave } from './rpg-types';

/** What each further badge puts on the shelves (cumulative). */
const STOCK_TIERS: readonly (readonly ItemId[])[] = [
  ['poke-ball', 'potion', 'antidote', 'paralyze-heal', 'awakening', 'burn-heal', 'revive', 'repel', 'sitrus-berry', 'lum-berry'],
  ['great-ball', 'net-ball', 'super-potion', 'ice-heal', 'ether', 'muscle-band', 'wise-glasses', 'exp-share'],
  ['dusk-ball', 'full-heal', 'leftovers'],
  ['ultra-ball', 'quick-ball', 'hyper-potion', 'max-ether'],
  ['max-potion', 'max-revive'],
];

export function martStock(badges: readonly string[]): ItemId[] {
  const open = new Set(STOCK_TIERS.slice(0, badges.length + 1).flat());
  return ITEM_ORDER.filter((id) => open.has(id));
}

export function buyPrice(id: ItemId): number {
  return ITEMS[id].price;
}

/** The price at the counter, with a discount factor (the Haggler boon). */
export function unitPrice(id: ItemId, discount = 1): number {
  return Math.round(buyPrice(id) * discount);
}

export function sellPrice(id: ItemId): number {
  return Math.floor(ITEMS[id].price / 2);
}

/** Key items stay with their owner; anything worthless is not bought back. */
export function sellable(id: ItemId): boolean {
  return ITEMS[id].category !== 'key' && sellPrice(id) > 0;
}

/** Selling these asks first: held items and anything expensive. */
export function needsConfirm(id: ItemId): boolean {
  return ITEMS[id].category === 'held' || buyPrice(id) >= 1000;
}

export const QUANTITIES = [1, 5, 10, 'max'] as const;
export type Quantity = (typeof QUANTITIES)[number];

/** Most of one item bought at once, and most the Bag holds of it. */
const PER_PURCHASE = 99;
const BAG_MAX = 999;

/** How many of `id` can be bought now. */
export function buyLimit(save: Pick<RpgSave, 'money' | 'bag'>, id: ItemId, discount = 1): number {
  const owned = save.bag[id] ?? 0;
  if (ITEMS[id].category === 'key') return owned || save.money < unitPrice(id, discount) ? 0 : 1;
  const afford = Math.floor(save.money / Math.max(1, unitPrice(id, discount)));
  return Math.max(0, Math.min(PER_PURCHASE, BAG_MAX - owned, afford));
}

/** The count a picked quantity stands for, given the most possible. */
export function resolveQuantity(quantity: Quantity, limit: number): number {
  return quantity === 'max' ? limit : quantity;
}

/** Ten Poké Balls at once come with a Premier Ball. */
export function premierBonus(id: ItemId, qty: number): number {
  return id === 'poke-ball' ? Math.floor(qty / 10) : 0;
}

/** Null when it cannot be done (too poor, key item already owned). */
export function buyItems(save: RpgSave, id: ItemId, qty: number, discount = 1): RpgSave | null {
  if (qty < 1 || qty > buyLimit(save, id, discount)) return null;
  const bag = { ...save.bag, [id]: (save.bag[id] ?? 0) + qty };
  const bonus = premierBonus(id, qty);
  if (bonus) bag['premier-ball'] = (bag['premier-ball'] ?? 0) + bonus;
  return { ...save, bag, money: save.money - unitPrice(id, discount) * qty };
}

export function sellItems(save: RpgSave, id: ItemId, qty: number): RpgSave | null {
  const owned = save.bag[id] ?? 0;
  if (!sellable(id) || qty < 1 || qty > owned) return null;
  const bag = { ...save.bag, [id]: owned - qty };
  if (!bag[id]) delete bag[id];
  return { ...save, bag, money: save.money + sellPrice(id) * qty };
}
