/** The Bag: counting, adding, spending and using items on the field. Pure; callers store the returned save. */
import { asName } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { ITEMS, bagIdForHeld, curesStatus } from './items-catalog';
import { restorePp } from './ethers';
import { giveHeldItem, takeHeldItem } from './party';
import type { ItemId, RpgSave } from './rpg-types';

export function itemCount(save: RpgSave, id: ItemId): number {
  return save.bag[id] ?? 0;
}

export function addItem(save: RpgSave, id: ItemId, qty = 1): RpgSave {
  return { ...save, bag: { ...save.bag, [id]: itemCount(save, id) + qty } };
}

/** The bag with one `id` less; an emptied entry disappears. */
function without(bag: RpgSave['bag'], id: ItemId): RpgSave['bag'] {
  const next = { ...bag, [id]: (bag[id] ?? 0) - 1 };
  if (next[id] === 0) delete next[id];
  return next;
}

/** Remove one of an item; null if none were held. */
export function consumeItem(save: RpgSave, id: ItemId): RpgSave | null {
  return itemCount(save, id) <= 0 ? null : { ...save, bag: without(save.bag, id) };
}

export function spend(save: RpgSave, amount: number): RpgSave | null {
  return save.money < amount ? null : { ...save, money: save.money - amount };
}

export interface ItemUse {
  /** What to tell the player. */
  readonly message: string;
  /** The save after the item worked; absent when nothing happened. */
  readonly save?: RpgSave;
}

/** For an Ether: the full PP per move of the target, and the move picked. */
export interface PpTarget {
  readonly max: readonly number[];
  readonly move?: number;
}

/** Use a healing/status/revive/PP/held/field item from the field menu. */
export function useFieldItem(save: RpgSave, id: ItemId, index: number, pp?: PpTarget): ItemUse {
  const def = ITEMS[id];
  if (!def || itemCount(save, id) <= 0) return { message: 'You have none of those.' };
  // Field-wide items apply to the world, not a party member.
  if (def.repel) {
    if ((save.repelSteps ?? 0) > 0) return { message: 'A Repel is already working.' };
    return {
      message: `Wild Pokémon will keep away for ${def.repel} steps.`,
      save: { ...save, bag: without(save.bag, id), repelSteps: def.repel },
    };
  }
  const mon = save.party[index];
  if (!mon) return { message: 'No Pokémon there.' };
  let t = { ...mon };
  const name = t.nickname ? asName(titleCase(t.nickname)) : titleCase(t.species);
  let message: string;
  if (def.held) {
    if (mon.heldItem === def.held) return { message: `${name} is already holding that.` };
    const r = giveHeldItem(save.party, index, def.held);
    const bag = without(save.bag, id);
    const backId = r.replaced ? bagIdForHeld(r.replaced) : null;
    if (backId) bag[backId] = (bag[backId] ?? 0) + 1;
    return {
      message: backId
        ? `${name} now holds the ${def.name} — the ${ITEMS[backId].name} went back in the Bag.`
        : `${name} is now holding the ${def.name}.`,
      save: { ...save, party: r.party, bag },
    };
  }
  if (def.revive) {
    if (t.currentHp > 0) return { message: 'It would have no effect.' };
    t.currentHp = Math.max(1, Math.floor(t.maxHp * def.revive));
    t.status = 'none';
    message = `${name} was revived!`;
  } else if (def.heal !== undefined) {
    if (t.currentHp <= 0) return { message: `${name} has fainted — use a Revive.` };
    if (t.currentHp >= t.maxHp) return { message: 'HP is already full.' };
    t.currentHp = Math.min(t.maxHp, t.currentHp + (def.heal === Infinity ? t.maxHp : def.heal));
    message = `${name} recovered HP!`;
  } else if (def.cure) {
    if (!curesStatus(def.cure, t.status)) return { message: 'It would have no effect.' };
    t.status = 'none';
    message = `${name}'s status was healed!`;
  } else if (def.pp !== undefined) {
    const next = pp && restorePp(mon, pp.max, def.pp, pp.move);
    if (!next) return { message: 'It would have no effect.' };
    t = next;
    message = `${name}'s PP were restored!`;
  } else {
    return { message: 'You cannot use that here.' };
  }
  const party = save.party.map((m, i) => (i === index ? t : m));
  return { message, save: { ...save, party, bag: without(save.bag, id) } };
}

/** Unequip a party member's held item back into the Bag; null if it held nothing. */
export function takeHeld(save: RpgSave, index: number): ItemUse | null {
  const r = takeHeldItem(save.party, index);
  if (!r.taken) return null;
  const backId = bagIdForHeld(r.taken);
  const bag = backId ? { ...save.bag, [backId]: (save.bag[backId] ?? 0) + 1 } : save.bag;
  const mon = save.party[index]!;
  return {
    message: `Took the ${backId ? ITEMS[backId].name : 'item'} from ${mon.nickname ? asName(titleCase(mon.nickname)) : titleCase(mon.species)}.`,
    save: { ...save, party: r.party, bag },
  };
}
