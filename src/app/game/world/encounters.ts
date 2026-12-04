/**
 * Wild-encounter generation and a catch mini-loop for the World Explorer's
 * Expedition mode. Pure and seeded so a roam is reproducible and unit-testable.
 * Encounters are drawn from a region's native dex range. Every species has a fixed
 * rarity in its area (legendaries are always rare), which sets how often it shows up,
 * its level band and its base catch rate. Balls are a limited, earned resource — better
 * balls raise the odds, a miss costs the ball and a rare Pokémon may flee — and roams lean
 * toward species the player has not caught yet, so a region can actually be completed.
 */
import { SeededRng } from '../../core/utils/rng';
import { LEGENDARY_POOL } from '../tournament/pools';
import { regionDexCount, type Region } from './regions';

export type Rarity = 'common' | 'uncommon' | 'rare';

export interface WildEncounter {
  readonly dex: number;
  readonly name: string;
  readonly level: number;
  readonly rarity: Rarity;
  /** Base catch chance before ball modifiers (0..1). */
  readonly catchRate: number;
}

export type BallId = 'poke' | 'great' | 'ultra';

export const BALLS: Record<BallId, { label: string; mult: number }> = {
  poke: { label: 'Poké Ball', mult: 1 },
  great: { label: 'Great Ball', mult: 1.5 },
  ultra: { label: 'Ultra Ball', mult: 2 },
};

const RARITY: Record<Rarity, { weight: number; level: [number, number]; base: number }> = {
  common: { weight: 60, level: [4, 16], base: 0.7 },
  uncommon: { weight: 30, level: [12, 28], base: 0.45 },
  rare: { weight: 10, level: [22, 40], base: 0.25 },
};

function pickRarity(rng: SeededRng): Rarity {
  const roll = rng.int(1, 100);
  if (roll <= RARITY.common.weight) return 'common';
  if (roll <= RARITY.common.weight + RARITY.uncommon.weight) return 'uncommon';
  return 'rare';
}

/**
 * The fixed rarity of a species in its area: legendaries and mythicals are always rare,
 * everyone else gets a stable tier from a per-area hash (about 60 / 30 / 10 %).
 */
export function rarityForDex(region: Region, dex: number): Rarity {
  if (LEGENDARY_POOL.includes(dex)) return 'rare';
  return pickRarity(new SeededRng(`rarity-${region.id}-${dex}`));
}

const tiersCache = new Map<string, Record<Rarity, number[]>>();

/** Natives of a region with a given rarity (computed once per region). */
function nativesOf(region: Region, rarity: Rarity): number[] {
  let tiers = tiersCache.get(region.id);
  if (!tiers) {
    tiers = { common: [], uncommon: [], rare: [] };
    for (let dex = region.dexStart; dex <= region.dexEnd; dex++) {
      tiers[rarityForDex(region, dex)].push(dex);
    }
    tiersCache.set(region.id, tiers);
  }
  return tiers[rarity];
}

/** Chance (0..1) a roam leans toward a species the player has not caught yet. */
export const UNCAUGHT_BIAS = 0.4;

/**
 * Generate a deterministic wild encounter within a region: first the rarity tier
 * (common / uncommon / rare by weight), then a native of that tier. With `caught`, a roam
 * leans toward uncaught species ({@link UNCAUGHT_BIAS}) so completion is not pure
 * coupon-collecting.
 */
export function rollEncounter(
  region: Region,
  seed: number | string,
  caught: ReadonlySet<number> = new Set(),
): WildEncounter {
  const rng = new SeededRng(`enc-${region.id}-${seed}`);
  let rarity = pickRarity(rng);
  let pool = nativesOf(region, rarity);
  if (!pool.length) {
    rarity = 'common';
    pool = nativesOf(region, 'common');
  }
  let dex = pool.length ? rng.pick(pool) : rng.int(region.dexStart, region.dexEnd);
  if (caught.size && rng.next() < UNCAUGHT_BIAS) {
    const fresh = pool.filter((d) => !caught.has(d));
    if (fresh.length) dex = rng.pick(fresh);
  }
  const [lo, hi] = RARITY[rarity].level;
  return {
    dex,
    name: `#${dex}`,
    level: rng.int(lo, hi),
    rarity,
    catchRate: RARITY[rarity].base,
  };
}

/* ------------------------------------------------------------ ball pouch */

/** How many balls of each kind the expedition pouch holds. */
export type BallPouch = Readonly<Record<BallId, number>>;

/** A fresh pouch (and the daily refill floor for Poké/Great Balls). */
export const STARTER_POUCH: BallPouch = { poke: 15, great: 3, ultra: 1 };
const DAILY_FLOOR: BallPouch = { poke: 10, great: 2, ultra: 0 };
const POUCH_CAP = 99;

/** Shape guard for a stored pouch (missing / broken counts fall back to the starter pouch). */
export function parsePouch(v: unknown): BallPouch {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return STARTER_POUCH;
  const r = v as Record<string, unknown>;
  const n = (k: BallId): number => {
    const x = r[k];
    return typeof x === 'number' && Number.isInteger(x) && x >= 0
      ? Math.min(POUCH_CAP, x)
      : STARTER_POUCH[k];
  };
  return { poke: n('poke'), great: n('great'), ultra: n('ultra') };
}

/** The once-a-day restock: Poké and Great Balls are topped up to a floor. */
export function dailyRestock(pouch: BallPouch): BallPouch {
  return {
    poke: Math.max(pouch.poke, DAILY_FLOOR.poke),
    great: Math.max(pouch.great, DAILY_FLOOR.great),
    ultra: Math.max(pouch.ultra, DAILY_FLOOR.ultra),
  };
}

/** Spend one ball of a kind (unchanged when none is left). */
export function spendBall(pouch: BallPouch, ball: BallId): BallPouch {
  return pouch[ball] > 0 ? { ...pouch, [ball]: pouch[ball] - 1 } : pouch;
}

/**
 * Balls earned for a catch: a new species pays a Poké Ball, an uncommon one a Great Ball,
 * a rare one an Ultra Ball — so the strongest balls must be earned.
 */
export function catchBounty(
  encounter: WildEncounter,
  isNew: boolean,
): Partial<Record<BallId, number>> {
  const out: Partial<Record<BallId, number>> = {};
  if (isNew) out.poke = 1;
  if (encounter.rarity === 'uncommon') out.great = 1;
  if (encounter.rarity === 'rare') out.ultra = 1;
  return out;
}

/** Add earned balls to the pouch (capped). */
export function addBalls(pouch: BallPouch, add: Partial<Record<BallId, number>>): BallPouch {
  return {
    poke: Math.min(POUCH_CAP, pouch.poke + (add.poke ?? 0)),
    great: Math.min(POUCH_CAP, pouch.great + (add.great ?? 0)),
    ultra: Math.min(POUCH_CAP, pouch.ultra + (add.ultra ?? 0)),
  };
}

/** Chance (0..1) a Pokémon flees after breaking free: rarer ones are skittish. */
export function fleeChance(encounter: WildEncounter): number {
  return encounter.rarity === 'rare' ? 0.3 : encounter.rarity === 'uncommon' ? 0.12 : 0;
}

/** Resolve a flee check against an explicit roll in [0, 1). */
export function fleesAfterMiss(encounter: WildEncounter, roll: number): boolean {
  return roll < fleeChance(encounter);
}

/** Effective catch chance for an encounter with a given ball, capped at 95%. */
export function catchChance(encounter: WildEncounter, ball: BallId): number {
  return Math.min(0.95, encounter.catchRate * BALLS[ball].mult);
}

/** Resolve a catch attempt against an explicit roll in [0, 1). */
export function attemptCatch(encounter: WildEncounter, ball: BallId, roll: number): boolean {
  return roll < catchChance(encounter, ball);
}

/** Percentage of a region's native dex the player has registered. */
export function regionCompletion(caught: ReadonlySet<number>, region: Region): number {
  let owned = 0;
  for (let dex = region.dexStart; dex <= region.dexEnd; dex++) if (caught.has(dex)) owned++;
  return Math.round((owned / regionDexCount(region)) * 100);
}

/** How many of a region's natives the player has registered. */
export function regionCaught(caught: ReadonlySet<number>, region: Region): number {
  let owned = 0;
  for (let dex = region.dexStart; dex <= region.dexEnd; dex++) if (caught.has(dex)) owned++;
  return owned;
}
