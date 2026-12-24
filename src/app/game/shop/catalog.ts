/** Everything the coin shop sells. Only looks, at fixed prices: no chance and no offers that end. */
import { backgroundItem } from './backgrounds';
import { frameItem } from './frames';
import { accentItem, ownsItem, type OwnedItems } from './owned';

export type ShopKind = 'accent' | 'frame' | 'backdrop';

export interface ShopItem {
  /** `accent:lagoon` – stored with the purchase, so never rename it. */
  readonly id: string;
  readonly kind: ShopKind;
  /** English name, translated where it is shown. */
  readonly name: string;
  readonly price: 150 | 400 | 900 | 2000;
}

export const SHOP_ITEMS: readonly ShopItem[] = [
  { id: accentItem('lagoon'), kind: 'accent', name: 'Lagoon', price: 150 },
  { id: accentItem('meadow'), kind: 'accent', name: 'Meadow', price: 150 },
  { id: accentItem('peach'), kind: 'accent', name: 'Peach', price: 400 },
  { id: accentItem('orchid'), kind: 'accent', name: 'Orchid', price: 400 },
  { id: accentItem('moonlight'), kind: 'accent', name: 'Moonlight', price: 900 },
  { id: frameItem('double'), kind: 'frame', name: 'Double line', price: 150 },
  { id: frameItem('dots'), kind: 'frame', name: 'Dotted trail', price: 150 },
  { id: frameItem('leaves'), kind: 'frame', name: 'Leaf corners', price: 400 },
  { id: frameItem('stars'), kind: 'frame', name: 'Star corners', price: 400 },
  { id: frameItem('crystal'), kind: 'frame', name: 'Crystal edge', price: 900 },
  { id: backgroundItem('beach'), kind: 'backdrop', name: 'Beach', price: 150 },
  { id: backgroundItem('forest'), kind: 'backdrop', name: 'Forest', price: 400 },
  { id: backgroundItem('desert'), kind: 'backdrop', name: 'Desert', price: 400 },
  { id: backgroundItem('cave'), kind: 'backdrop', name: 'Cave', price: 400 },
  {
    id: backgroundItem('night-mountains'),
    kind: 'backdrop',
    name: 'Mountains by night',
    price: 900,
  },
  { id: backgroundItem('league'), kind: 'backdrop', name: 'League hall', price: 2000 },
];

export type BuyResult =
  | { readonly ok: true; readonly owned: OwnedItems }
  | { readonly ok: false; readonly why: 'unknown' | 'owned' | 'coins' };

/** Buy `id` with `balance` coins at hand. */
export function buyItem(owned: OwnedItems, id: string, balance: number): BuyResult {
  const item = SHOP_ITEMS.find((i) => i.id === id);
  if (!item) return { ok: false, why: 'unknown' };
  if (ownsItem(owned, id)) return { ok: false, why: 'owned' };
  if (balance < item.price) return { ok: false, why: 'coins' };
  return { ok: true, owned: { ...owned, [id]: item.price } };
}

/** True when `balance` coins are enough for something that is not owned yet. */
export function canBuySomething(owned: OwnedItems, balance: number): boolean {
  return SHOP_ITEMS.some((i) => !ownsItem(owned, i.id) && balance >= i.price);
}
