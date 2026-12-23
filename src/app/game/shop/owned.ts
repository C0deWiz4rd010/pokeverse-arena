/**
 * What the player bought in the coin shop. Kept tiny and free of the catalogue: the theme service
 * in the start bundle needs it to know which colours may be worn.
 */
import type { KeyValueStore } from '../../core/storage/envelope-store';
import { asCount, isRecord, type Guard } from '../../core/storage/guards';

export const SHOP_OWNED_KEY = 'shop:owned';

/** Item id → coins paid for it. One record for both, so coins and items can never disagree. */
export type OwnedItems = Readonly<Record<string, number>>;

export const NOTHING_OWNED: OwnedItems = {};

const MAX_ITEMS = 500;
const MAX_ID = 64;
const MAX_PRICE = 1_000_000;

/** Ids this build does not know are kept; an item with a damaged price stays owned, for 0 coins. */
export const asOwned: Guard<OwnedItems> = (v) => {
  if (!isRecord(v)) return undefined;
  const items = Object.entries(v).filter(([id]) => id && id.length <= MAX_ID);
  return Object.fromEntries(
    items.slice(0, MAX_ITEMS).map(([id, paid]) => {
      const price = asCount(paid) ?? 0;
      return [id, price <= MAX_PRICE ? price : 0];
    }),
  );
};

export function readOwned(store: Pick<KeyValueStore, 'read'>): OwnedItems {
  return store.read(SHOP_OWNED_KEY, NOTHING_OWNED, asOwned);
}

export function ownsItem(owned: OwnedItems, id: string): boolean {
  return Object.hasOwn(owned, id);
}

/** Coins spent so far: what was really paid, so a later price change never touches old purchases. */
export function spentOn(owned: OwnedItems): number {
  return Object.values(owned).reduce((sum, paid) => sum + paid, 0);
}

/** Shop id of the accent palette `themeId`. */
export function accentItem(themeId: string): string {
  return `accent:${themeId}`;
}
