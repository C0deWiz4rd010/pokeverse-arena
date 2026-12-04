import type { IconName } from '../../core/ui/icon/icons.data';

/**
 * Contest Hall logic — pure, deterministic and framework-free so it can be unit
 * tested in isolation. Berries carry the five PokéAPI flavours; each flavour
 * feeds one contest condition (spicy→Cool, dry→Beauty, sweet→Cute, bitter→Smart,
 * sour→Tough). A "Poffin mix" of berries builds a Pokémon's conditions, which
 * then drive its appeal score against a field of seeded rivals.
 */

export type Flavor = 'spicy' | 'dry' | 'sweet' | 'bitter' | 'sour';
export type ContestCategory = 'cool' | 'beauty' | 'cute' | 'smart' | 'tough';

export const FLAVORS: readonly Flavor[] = ['spicy', 'dry', 'sweet', 'bitter', 'sour'];

export interface CategoryInfo {
  readonly key: ContestCategory;
  readonly label: string;
  readonly flavor: Flavor;
  readonly icon: IconName;
  readonly accent: string;
}

export const CONTEST_CATEGORIES: readonly CategoryInfo[] = [
  { key: 'cool', label: 'Cool', flavor: 'spicy', icon: 'flame', accent: '#ff6b6b' },
  { key: 'beauty', label: 'Beauty', flavor: 'dry', icon: 'droplet', accent: '#4dabf7' },
  { key: 'cute', label: 'Cute', flavor: 'sweet', icon: 'candy', accent: '#f783ac' },
  { key: 'smart', label: 'Smart', flavor: 'bitter', icon: 'brain', accent: '#a78bfa' },
  { key: 'tough', label: 'Tough', flavor: 'sour', icon: 'shield', accent: '#82c91e' },
];

/** A berry and the potency of each of its five flavours (0 when absent). */
export interface Berry {
  readonly name: string;
  readonly flavors: Readonly<Record<Flavor, number>>;
}

export type Conditions = Record<ContestCategory, number>;

const ZERO_CONDITIONS: Conditions = {
  cool: 0,
  beauty: 0,
  cute: 0,
  smart: 0,
  tough: 0,
};

/** The contest category fed by a flavour. */
export function categoryForFlavor(flavor: Flavor): ContestCategory {
  return CONTEST_CATEGORIES.find((c) => c.flavor === flavor)!.key;
}

/** The flavour that feeds a contest category. */
export function flavorForCategory(category: ContestCategory): Flavor {
  return CONTEST_CATEGORIES.find((c) => c.key === category)!.flavor;
}

/**
 * Sum a mix of berries into the five contest conditions. Each berry's flavour
 * potency is added to the matching condition.
 */
export function mixConditions(berries: readonly Berry[]): Conditions {
  const out: Conditions = { ...ZERO_CONDITIONS };
  for (const berry of berries) {
    for (const flavor of FLAVORS) {
      out[categoryForFlavor(flavor)] += berry.flavors[flavor] ?? 0;
    }
  }
  return out;
}

/** Berries past the fourth clash and reduce sheen; mirrors the games' feel. */
export const MAX_MIX = 4;

export interface ContestEntrant {
  readonly name: string;
  readonly score: number;
  readonly isPlayer: boolean;
}

/* ================================ performer =============================== */

/** The types that shine in each category (a performer's stage affinity). */
const CATEGORY_TYPES: Record<ContestCategory, readonly string[]> = {
  cool: ['fire', 'dragon', 'electric', 'fighting', 'dark'],
  beauty: ['water', 'ice', 'flying', 'fairy'],
  cute: ['normal', 'fairy', 'bug', 'grass'],
  smart: ['psychic', 'ghost', 'steel', 'dark'],
  tough: ['rock', 'ground', 'fighting', 'poison', 'steel'],
};

/**
 * How well a performer suits each category: 1 (neutral), +0.25 for each of its types that
 * shines there. The performance scales the condition by it and adds a stage-presence bonus,
 * so the Pokémon on stage actually matters.
 */
export function performerAffinity(types: readonly string[]): Record<ContestCategory, number> {
  const out = {} as Record<ContestCategory, number>;
  for (const c of CONTEST_CATEGORIES) {
    const hits = types.filter((t) => CATEGORY_TYPES[c.key].includes(t)).length;
    out[c.key] = 1 + 0.25 * Math.min(2, hits);
  }
  return out;
}

/* ================================== pantry ================================= */

/** Berries in stock per berry name. Using a berry in a Poffin mix spends one. */
export type BerryStock = Readonly<Record<string, number>>;

/** Every berry starts with this many in the pantry. */
export const PANTRY_START = 3;
/** The daily restock tops every berry up to this floor. */
export const PANTRY_FLOOR = 2;
const PANTRY_CAP = 9;

/** Stock of one berry (berries never seen before start at {@link PANTRY_START}). */
export function stockOf(stock: BerryStock, name: string): number {
  return stock[name] ?? PANTRY_START;
}

/** Spend one of every berry in the mix. */
export function consumeMix(stock: BerryStock, mix: readonly Berry[]): BerryStock {
  const out: Record<string, number> = { ...stock };
  for (const b of mix) out[b.name] = Math.max(0, stockOf(stock, b.name) - 1);
  return out;
}

/** A won contest pays back one of each berry used (the prize basket). */
export function rewardMix(stock: BerryStock, mix: readonly Berry[]): BerryStock {
  const out: Record<string, number> = { ...stock };
  for (const b of mix) out[b.name] = Math.min(PANTRY_CAP, stockOf(stock, b.name) + 1);
  return out;
}

/** The once-a-day restock: every known berry is topped up to {@link PANTRY_FLOOR}. */
export function restockPantry(stock: BerryStock): BerryStock {
  const out: Record<string, number> = {};
  for (const [name, n] of Object.entries(stock)) out[name] = Math.max(n, PANTRY_FLOOR);
  return out;
}

/** Shape guard for a stored pantry. */
export function parseBerryStock(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [name, n] of Object.entries(v as Record<string, unknown>)) {
    if (typeof n === 'number' && Number.isInteger(n) && n >= 0) {
      out[name] = Math.min(PANTRY_CAP, n);
    }
  }
  return out;
}

/* ============================ multi-round appeals =========================== */

export type ContestRank = 'normal' | 'super' | 'hyper' | 'master';

export interface RankInfo {
  readonly key: ContestRank;
  readonly label: string;
  /** Rival per-round appeal band [min, max] at this rank. */
  readonly rivalBand: readonly [number, number];
}

export const CONTEST_RANKS: readonly RankInfo[] = [
  { key: 'normal', label: 'Normal Rank', rivalBand: [30, 66] },
  { key: 'super', label: 'Super Rank', rivalBand: [42, 80] },
  { key: 'hyper', label: 'Hyper Rank', rivalBand: [56, 92] },
  { key: 'master', label: 'Master Rank', rivalBand: [70, 104] },
];

export function rankInfo(rank: ContestRank): RankInfo {
  return CONTEST_RANKS.find((r) => r.key === rank)!;
}

export function nextRank(rank: ContestRank): ContestRank | null {
  const i = CONTEST_RANKS.findIndex((r) => r.key === rank);
  return i >= 0 && i < CONTEST_RANKS.length - 1 ? CONTEST_RANKS[i + 1]!.key : null;
}

/* ========================= per-category ranks & ribbons ===================== */

/**
 * Each category climbs its own rank ladder (like the games: Normal → Super → Hyper →
 * Master for Cool, Beauty, Cute, Smart and Tough), so there are 5 × 4 ribbons to win.
 */
export type CategoryRanks = Readonly<Record<ContestCategory, ContestRank>>;

export function uniformRanks(rank: ContestRank = 'normal'): CategoryRanks {
  return { cool: rank, beauty: rank, cute: rank, smart: rank, tough: rank };
}

const RANK_KEYS = CONTEST_RANKS.map((r) => r.key) as readonly string[];
const isRank = (v: unknown): v is ContestRank => typeof v === 'string' && RANK_KEYS.includes(v);

/**
 * Stored per-category ranks; an older save with a single global rank seeds every category
 * with it (so nobody drops a rank in the migration).
 */
export function parseCategoryRanks(v: unknown, legacy?: unknown): CategoryRanks {
  const base = uniformRanks(isRank(legacy) ? legacy : 'normal');
  if (!v || typeof v !== 'object' || Array.isArray(v)) return base;
  const r = v as Record<string, unknown>;
  const out = { ...base };
  for (const c of CONTEST_CATEGORIES) {
    const value = r[c.key];
    if (isRank(value)) out[c.key] = value;
  }
  return out;
}

/** The ribbon id for winning a category at a rank (e.g. `cool:super`). */
export function ribbonId(category: ContestCategory, rank: ContestRank): string {
  return `${category}:${rank}`;
}

/** Ribbons won in a category (old saves stored a bare category for its first ribbon). */
export function ribbonsIn(ribbons: ReadonlySet<string>, category: ContestCategory): number {
  return CONTEST_RANKS.filter(
    (r) => ribbons.has(ribbonId(category, r.key)) || (r.key === 'normal' && ribbons.has(category)),
  ).length;
}
