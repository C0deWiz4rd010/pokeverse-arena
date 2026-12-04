/**
 * Shared economy helpers for the roguelike modes (Ascension Spire, Odyssey): coin income with
 * relic multipliers, duplicate-relic refunds and held-item assignment. Pure — the services
 * keep the signals and toasts.
 */
import type { Battler, ItemId } from '../engine';
import { coinMultiplier, type RelicId } from '../spire/relics';

/** Coins refunded when a relic the player already owns is offered again. */
export const DUPLICATE_RELIC_REFUND = 40;

/** Coins actually earned for a base amount, scaled by the owned relics (never negative). */
export function coinsEarned(base: number, relics: readonly RelicId[]): number {
  if (base <= 0) return 0;
  return Math.round(base * coinMultiplier(relics));
}

export interface RelicGrant {
  readonly relics: readonly RelicId[];
  /** Base coins to pay out (before multipliers) when the relic was a duplicate, else 0. */
  readonly refund: number;
  readonly duplicate: boolean;
}

/** Add a relic to the owned list, or turn a duplicate into a coin refund. */
export function grantRelic(owned: readonly RelicId[], id: RelicId): RelicGrant {
  if (owned.includes(id)) return { relics: owned, refund: DUPLICATE_RELIC_REFUND, duplicate: true };
  return { relics: [...owned, id], refund: 0, duplicate: false };
}

/**
 * Give `item` to the first member without one (or the lead when everyone holds something).
 * Prefer {@link firstFreeHolder} + {@link giveItem} so a full party can choose whom to swap.
 */
export function equipFirstFree(
  party: readonly Battler[],
  item: ItemId,
): { readonly party: Battler[]; readonly index: number } {
  const free = party.findIndex((m) => !m.item);
  const index = free >= 0 ? free : 0;
  return { party: party.map((m, i) => (i === index ? { ...m, item } : m)), index };
}

/** Index of the first member holding nothing, or -1 when everyone holds an item. */
export function firstFreeHolder(party: readonly Battler[]): number {
  return party.findIndex((m) => !m.item);
}

/**
 * Hand `item` to the member at `index`, swapping out whatever it held (returned as
 * `replaced`, so the caller can say which item left the party instead of overwriting it
 * silently).
 */
export function giveItem(
  party: readonly Battler[],
  index: number,
  item: ItemId,
): { readonly party: Battler[]; readonly replaced: ItemId | undefined } {
  const replaced = party[index]?.item;
  return { party: party.map((m, i) => (i === index ? { ...m, item } : m)), replaced };
}

/** Coins paid for a held item the player decides not to give to anyone. */
export const ITEM_SELL_VALUE = 30;

/** The relics not owned yet (draft and shop stock never offer one the player already has). */
export function unownedRelics<T extends { readonly id: RelicId }>(
  all: readonly T[],
  owned: readonly RelicId[],
): T[] {
  return all.filter((r) => !owned.includes(r.id));
}
