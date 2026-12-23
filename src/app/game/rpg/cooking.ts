/** Camp dishes: cooking them, playing at the fire and the bonus a meal brings into battle. */
import type { StatKey } from '../../core/utils/stat-calculator';
import { befriend } from './happiness';
import { consumeItem, itemCount } from './inventory';
import type { BerryId, DishId, RpgSave } from './rpg-types';

const MEAL_FRIENDSHIP = 8;
const PLAY_FRIENDSHIP = 4;

export interface Dish {
  readonly id: DishId;
  readonly name: string;
  readonly bonus: string;
  readonly needs: readonly (readonly [BerryId, number])[];
  /** Percent added to these stats; HP is never among them. */
  readonly stats?: Partial<Record<Exclude<StatKey, 'hp'>, number>>;
  readonly xp?: number;
  readonly catch?: number;
}

export const DISHES: readonly Dish[] = [
  { id: 'skewer', name: 'Spicy Skewer', bonus: 'Attack and Sp. Atk +8%', needs: [['cheri-berry', 2]], stats: { attack: 8, 'special-attack': 8 } },
  { id: 'stew', name: 'Trail Stew', bonus: 'Defense and Sp. Def +10%', needs: [['oran-berry', 2], ['cheri-berry', 1]], stats: { defense: 10, 'special-defense': 10 } },
  { id: 'compote', name: 'Sweet Compote', bonus: 'XP +20%', needs: [['pecha-berry', 3]], xp: 1.2 },
  { id: 'tart', name: 'Lucky Tart', bonus: 'Catch rate ×1.2', needs: [['pecha-berry', 2], ['leppa-berry', 1]], catch: 1.2 },
  { id: 'salad', name: 'Zesty Salad', bonus: 'Speed +10%', needs: [['leppa-berry', 2]], stats: { speed: 10 } },
];

const dishOf = (id: DishId): Dish => DISHES.find((d) => d.id === id)!;

/** A day's claim is used; a clock set back does not open it again. */
export const claimed = (stored: string | undefined, today: string): boolean => stored !== undefined && stored >= today;

/** The berries still needed for a dish. */
export function missingFor(save: RpgSave, id: DishId): { item: BerryId; qty: number }[] {
  return dishOf(id)
    .needs.map(([item, need]) => ({ item, qty: need - itemCount(save, item) }))
    .filter((m) => m.qty > 0);
}

export const canCook = (save: RpgSave, id: DishId): boolean => !missingFor(save, id).length;

/** Cook a dish: berries are used up, the meal replaces the last one, the first of the day warms friendship. */
export function cook(save: RpgSave, id: DishId, day: string): { save: RpgSave; befriended: boolean } | null {
  if (!canCook(save, id)) return null;
  let next = save;
  for (const [item, need] of dishOf(id).needs) for (let i = 0; i < need; i++) next = consumeItem(next, item)!;
  const befriended = !claimed(save.camp?.fed, day) && save.party.some((m) => m.currentHp > 0);
  return {
    befriended,
    save: {
      ...next,
      camp: { ...next.camp, meal: id, ...(befriended ? { fed: day } : {}) },
      party: befriended ? next.party.map((m) => (m.currentHp > 0 ? befriend(m, MEAL_FRIENDSHIP) : m)) : next.party,
    },
  };
}

/** Once a day; null when the team already played or there is none. */
export function playWithTeam(save: RpgSave, day: string): RpgSave | null {
  if (claimed(save.camp?.played, day) || !save.party.length) return null;
  return {
    ...save,
    camp: { ...save.camp, played: day },
    party: save.party.map((m) => befriend(m, PLAY_FRIENDSHIP)),
  };
}

export function mealOf(save: Pick<RpgSave, 'camp'>): Dish | null {
  return save.camp?.meal ? dishOf(save.camp.meal) : null;
}

/** A partner's battle stats with the meal's bonus. */
export function mealStats(stats: Record<StatKey, number>, save: Pick<RpgSave, 'camp'>): Record<StatKey, number> {
  const bonus = mealOf(save)?.stats;
  if (!bonus) return stats;
  const out = { ...stats };
  for (const [key, percent] of Object.entries(bonus) as [StatKey, number][]) out[key] = Math.floor((out[key] * (100 + percent)) / 100);
  return out;
}
