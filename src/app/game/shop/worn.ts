/**
 * Which of the bought looks are in use. Accent colours are not here: the theme keeps its own
 * choice, which is a setting and survives a reset.
 */
import type { KeyValueStore } from '../../core/storage/envelope-store';
import { isRecord, type Guard } from '../../core/storage/guards';
import { ownsItem, type OwnedItems } from './owned';

export const SHOP_WORN_KEY = 'shop:worn';

export type WornKind = 'frame' | 'backdrop';

/** Kind → item id. */
export type Worn = Readonly<Partial<Record<WornKind, string>>>;

export const NOTHING_WORN: Worn = {};

const MAX_KINDS = 20;
const MAX_TEXT = 64;

/** Kinds this build does not know are kept. */
export const asWorn: Guard<Worn> = (v) => {
  if (!isRecord(v)) return undefined;
  const entries = Object.entries(v).filter(
    ([kind, id]) =>
      kind.length <= MAX_TEXT && typeof id === 'string' && id && id.length <= MAX_TEXT,
  );
  return Object.fromEntries(entries.slice(0, MAX_KINDS));
};

export function readWorn(store: Pick<KeyValueStore, 'read'>): Worn {
  return store.read(SHOP_WORN_KEY, NOTHING_WORN, asWorn);
}

/** The item of `kind` in use, or null when none is or it was not bought. */
export function wornItem(worn: Worn, owned: OwnedItems, kind: WornKind): string | null {
  const id = worn[kind];
  return id && ownsItem(owned, id) ? id : null;
}
