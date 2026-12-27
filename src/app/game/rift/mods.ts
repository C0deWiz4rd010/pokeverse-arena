/**
 * Adds up what a build, the comforts of the camp, the help and the risk do to a room. The rules only
 * know the sum, never where it comes from.
 *
 * Percentages of one source are added, those of different sources multiplied. So two boons are worth
 * what their cards say, and no source can cancel another one.
 */
import { FAMILIES, SET_VALUES, boonValue, familyOf } from './boons';
import { idiv } from './fixed';
import { ITEM_VALUES } from './items';
import type { BoonId, FamilyId, ItemId, Mods, RiftState } from './types';

/** Without a build, comfort, help or risk. */
export const NO_MODS: Mods = {
  boons: {},
  sets: {},
  items: [],
  hpPct: 100,
  damagePct: 100,
  cooldownPct: 100,
  areaPct: 100,
  takenPct: 100,
  healPct: 100,
  critPct: 100,
};

/** More maximum HP per level of the comfort, percent. */
export const COMFORT_HP = 5;
/** Cooldowns never get shorter than this percentage. */
export const COOLDOWN_LEAST = 60;
/** From this risk on healing is worth half. */
const RISK_HALVES_HEALING = 4;

export function foldMods(s: Pick<RiftState, 'build' | 'perks' | 'assist' | 'risk'>): Mods {
  const boons: Partial<Record<BoonId, 1 | 2>> = {};
  // Of two that are alike the higher rank counts, and they are one boon for the set.
  for (const { id, rank } of s.build.boons) if (rank > (boons[id] ?? 0)) boons[id] = rank;
  const sets = setsOf(Object.keys(boons) as BoonId[]);
  const items = [...new Set(s.build.items)];

  const boon = (id: BoonId): number => (boons[id] ? boonValue(id, boons[id]) : 0);
  const item = (id: ItemId): number => (items.includes(id) ? ITEM_VALUES[id] : 0);
  const cooldown = 100 - boon('electric-passive') - item('quick-claw');
  const heal = 100 + (sets.grass ? SET_VALUES.grass2 : 0);

  return {
    boons,
    sets,
    items,
    hpPct: percentOf(100 + boon('grass-passive'), 100 + COMFORT_HP * s.perks.hp),
    damagePct: 100 + item('life-orb'),
    cooldownPct: Math.max(COOLDOWN_LEAST, cooldown),
    areaPct: 100 + item('wide-lens'),
    takenPct: percentOf(100 - boon('rock-passive'), s.assist.damagePct),
    healPct: percentOf(heal, s.risk >= RISK_HALVES_HEALING ? 50 : 100),
    critPct: item('scope-lens') || 100,
  };
}

function percentOf(value: number, pct: number): number {
  return idiv(value * pct, 100);
}

/** The step each family has reached with different boons. */
function setsOf(ids: readonly BoonId[]): Mods['sets'] {
  const sets: Partial<Record<FamilyId, 2 | 4>> = {};
  for (const family of FAMILIES) {
    const count = ids.filter((id) => familyOf(id) === family).length;
    if (count >= 2) sets[family] = count >= 4 ? 4 : 2;
  }
  return sets;
}
