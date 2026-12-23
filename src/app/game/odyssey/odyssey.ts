/**
 * Odyssey — an endless, seeded, wave-based roguelike (PokéRogue-inspired):
 * march through cycling biomes, every victory dazes the foe for a catch
 * attempt, the team levels (and evolves) as the waves climb, and every species
 * you catch is permanently unlocked as a future starter.
 *
 * Pure logic + data — the feature service orchestrates, this module decides.
 */
import { SeededRng } from '../../core/utils/rng';
import { foeLevelBonus, type PactId } from '../run/pacts';
import { PHASED_BOSS_BONUS, odysseyBossScript, odysseyOmen } from '../run/run-rules';
import {
  HELD_ITEMS,
  type BossScriptId,
  type ItemId,
  type OmenId,
  type Terrain,
  type Weather,
} from '../engine';
import { relicById, type RelicId } from '../spire/relics';
import { appStore } from '../../core/storage/envelope-store';

export type WaveKind = 'wild' | 'elite' | 'boss';

/** A persistent battlefield condition a guardian imposes from turn one. */
export interface BossField {
  readonly weather?: Weather;
  readonly terrain?: Terrain;
  /** Short label for the wave preview ("Grassy Terrain", "Endless Rain"). */
  readonly label: string;
}

export interface BiomeDef {
  readonly id: string;
  readonly name: string;
  /** CSS color the wave header tints toward. */
  readonly tint: string;
  /** Wild species pool (dex ids). */
  readonly pool: readonly number[];
  /** The guardian fought on this biome's final wave. */
  readonly boss: number;
  /** The field its guardian imposes for the whole fight. */
  readonly field: BossField;
}

export const BIOMES: readonly BiomeDef[] = [
  {
    id: 'meadow',
    name: 'Whisper Meadow',
    tint: '#63bc5a',
    pool: [16, 19, 10, 13, 43, 25, 29, 32, 39],
    boss: 143,
    field: { terrain: 'grassy', label: 'Grassy Terrain' },
  },
  {
    id: 'forest',
    name: 'Gloomtangle Forest',
    tint: '#2f855a',
    pool: [46, 48, 102, 114, 123, 127, 214, 543, 12],
    boss: 3,
    field: { terrain: 'grassy', label: 'Grassy Terrain' },
  },
  {
    id: 'cavern',
    name: 'Echo Cavern',
    tint: '#8b7355',
    pool: [41, 74, 95, 66, 111, 304, 293, 524, 50],
    boss: 208,
    field: { weather: 'sand', label: 'Sandstorm' },
  },
  {
    id: 'coast',
    name: 'Siren Coast',
    tint: '#4d90d5',
    pool: [72, 90, 116, 118, 120, 129, 278, 456, 54],
    boss: 130,
    field: { weather: 'rain', label: 'Endless Rain' },
  },
  {
    id: 'volcano',
    name: 'Cinderpeak',
    tint: '#e25822',
    pool: [58, 77, 126, 218, 322, 240, 631, 66, 104],
    boss: 6,
    field: { weather: 'sun', label: 'Blazing Sun' },
  },
  {
    id: 'tundra',
    name: 'Frostveil Tundra',
    tint: '#73cec0',
    pool: [124, 215, 220, 361, 459, 582, 613, 87, 42],
    boss: 144,
    field: { weather: 'snow', label: 'Snowfall' },
  },
  {
    id: 'ruins',
    name: 'Hollow Ruins',
    tint: '#7b6bb0',
    pool: [92, 200, 353, 355, 425, 562, 607, 63, 96],
    boss: 94,
    field: { terrain: 'psychic', label: 'Psychic Terrain' },
  },
  {
    id: 'roost',
    name: "Dragon's Roost",
    tint: '#0b6dc3',
    pool: [147, 371, 443, 610, 621, 704, 133, 123, 142],
    boss: 149,
    field: { terrain: 'electric', label: 'Electric Terrain' },
  },
];

/** Waves per biome (boss on the last one). */
export const WAVES_PER_BIOME = 10;

/** The biome a 1-based wave belongs to (cycles forever, harder each loop). */
export function biomeForWave(wave: number): BiomeDef {
  const idx = Math.floor((wave - 1) / WAVES_PER_BIOME) % BIOMES.length;
  return BIOMES[idx]!;
}

/** How many full biome cycles are behind this wave (0 on the first lap). */
export function loopForWave(wave: number): number {
  return Math.floor((wave - 1) / (WAVES_PER_BIOME * BIOMES.length));
}

export function waveKind(wave: number): WaveKind {
  if (wave % WAVES_PER_BIOME === 0) return 'boss';
  if (wave % 5 === 0) return 'elite';
  return 'wild';
}

/** No Pokémon in the Odyssey — foe or team member — ever exceeds this level. */
export const LEVEL_CAP = 100;

/** Level bonus of an elite / boss wave on top of the curve. */
function kindBonus(kind: WaveKind, bossBonus: number): number {
  return kind === 'elite' ? 2 : kind === 'boss' ? bossBonus : 0;
}

/**
 * The uncapped foe level: brisk early, then steady; every completed loop of the biomes
 * adds a hard +15. Past {@link LEVEL_CAP} the surplus turns into stat boosts instead.
 */
export function rawFoeLevel(wave: number, kind: WaveKind = 'wild', bossBonus = 4): number {
  return 12 + Math.floor(wave * 1.6) + loopForWave(wave) * 15 + kindBonus(kind, bossBonus);
}

/** Foe level curve, capped at {@link LEVEL_CAP} after the elite/boss bonus. */
export function foeLevel(wave: number, kind: WaveKind = 'wild', bossBonus = 4): number {
  return Math.min(LEVEL_CAP, rawFoeLevel(wave, kind, bossBonus));
}

/**
 * Stat multiplier that keeps the march scaling once foes hit the level cap (around wave
 * 55): +1% per level above the cap, plus +10% per completed loop.
 */
export function foeStatBoost(wave: number, kind: WaveKind = 'wild', bossBonus = 4): number {
  const surplus = Math.max(0, rawFoeLevel(wave, kind, bossBonus) - LEVEL_CAP);
  return 1 + surplus * 0.01 + loopForWave(wave) * 0.1;
}

/** Foe team size: 1 wild / 2 elite / 2 boss, +1 per loop (at most 4). */
export function foeTeamSize(wave: number, kind: WaveKind): number {
  const base = kind === 'wild' ? 1 : 2;
  return Math.min(4, base + loopForWave(wave));
}

export interface WaveSpec {
  readonly wave: number;
  readonly kind: WaveKind;
  readonly biome: BiomeDef;
  /** Dex ids of the foe team (distinct; the guardian last on boss waves). */
  readonly species: readonly number[];
  readonly level: number;
  /** The level without a pact: what a catch is measured against. */
  readonly baseLevel: number;
  /** Chance (0–1) a thrown ball keeps the dazed lead foe after victory. */
  readonly catchChance: number;
  /** Completed loops of the biome cycle (0 on the first lap). */
  readonly loop: number;
  /** Stat multiplier past the level cap (1 = none). */
  readonly statBoost: number;
  /** Held items for the first foes (from the second loop on). */
  readonly items: readonly ItemId[];
  /** The phase of a guardian's ace (ruleset 1 only). */
  readonly boss?: BossScriptId;
  /** A rule twist for both sides (ruleset 1 only). */
  readonly omen?: OmenId;
}

/** The rules a march is played under (absent: a run from before ruleset 1). */
export interface WaveRules {
  readonly pacts: readonly PactId[];
}

/** The fully deterministic spec for a wave of a seeded run. */
export function waveSpec(wave: number, seed: string, rules?: WaveRules): WaveSpec {
  const rng = new SeededRng(`${seed}-w${wave}`);
  const biome = biomeForWave(wave);
  const kind = waveKind(wave);
  const loop = loopForWave(wave);
  const bossBonus = rules ? PHASED_BOSS_BONUS : 4;
  const baseLevel = foeLevel(wave, kind, bossBonus);
  const level = Math.min(LEVEL_CAP, baseLevel + (rules ? foeLevelBonus(rules.pacts) : 0));
  const size = foeTeamSize(wave, kind);
  const pool = rng.shuffle([...biome.pool]);
  let species: number[];
  if (kind === 'boss') {
    species = [...pool.filter((id) => id !== biome.boss).slice(0, size - 1), biome.boss];
  } else {
    species = pool.slice(0, size);
  }
  const items =
    loop > 0 ? rng.shuffle([...ITEM_POOL]).slice(0, Math.min(species.length, loop + 1)) : [];
  const catchChance = kind === 'wild' ? 0.65 : kind === 'elite' ? 0.45 : 0.25;
  const boss = rules && kind === 'boss' ? odysseyBossScript(biome.id) : undefined;
  const omen = rules
    ? odysseyOmen(seed, wave, { kind, loop, script: boss, pacts: rules.pacts })
    : undefined;
  return {
    wave,
    kind,
    biome,
    species,
    level,
    baseLevel,
    catchChance,
    loop,
    statBoost: foeStatBoost(wave, kind, bossBonus),
    items,
    ...(boss ? { boss } : {}),
    ...(omen ? { omen } : {}),
  };
}

/** A daily march starts with the same starter for everyone (seeded from the day). */
export function dailyStarter(seed: string): number {
  return new SeededRng(`${seed}-starter`).pick([...BASE_STARTERS]);
}

/** Levels the whole team gains for clearing a wave of `kind`. */
export function levelGain(kind: WaveKind): number {
  return kind === 'boss' ? 3 : kind === 'elite' ? 2 : 1;
}

/** Coins earned for clearing a wave (before relic multipliers). */
export function coinsForWave(wave: number, kind: WaveKind): number {
  return 18 + wave * 3 + (kind === 'boss' ? 60 : kind === 'elite' ? 22 : 0);
}

/* -------------------------------------------------------------- rewards */

export type OdysseyRewardKind = 'heal' | 'balls' | 'candy' | 'item' | 'coins';

export interface OdysseyReward {
  readonly kind: OdysseyRewardKind;
  readonly label: string;
  readonly desc: string;
  /** heal: fraction · balls: count · candy: levels · item: engine item id. */
  readonly payload: number | string;
}

const ITEM_POOL: readonly ItemId[] = [
  'leftovers',
  'sitrus-berry',
  'lum-berry',
  'muscle-band',
  'wise-glasses',
  'life-orb',
  'choice-scarf',
];

/** Display name of a held item. */
export function heldItemName(id: string): string {
  return HELD_ITEMS.find((i) => i.id === id)?.name ?? id;
}

/** Three distinct reward choices after a cleared wave (seeded); every one names its payload. */
export function generateOdysseyRewards(wave: number, seed: string): OdysseyReward[] {
  const rng = new SeededRng(`${seed}-reward-${wave}`);
  const purse = 40 + wave * 4;
  const gear = rng.pick([...ITEM_POOL]);
  const all: OdysseyReward[] = [
    {
      kind: 'heal',
      label: 'Take a breather',
      desc: 'The whole team recovers 40% HP.',
      payload: 0.4,
    },
    { kind: 'balls', label: 'Ball cache', desc: 'Pick up 2 Poké Balls.', payload: 2 },
    {
      kind: 'candy',
      label: 'Rare Candy',
      desc: 'One team member gains 2 extra levels.',
      payload: 2,
    },
    {
      kind: 'item',
      label: heldItemName(gear),
      desc: 'Found gear — choose who carries it.',
      payload: gear,
    },
    {
      kind: 'coins',
      label: 'Coin purse',
      desc: `A pouch of ${purse} coins for the next trader.`,
      payload: purse,
    },
  ];
  return rng.shuffle(all).slice(0, 3);
}

/* ----------------------------------------------------------------- shop */

/** Relics a wandering trader may stock (a curated cut of the Spire registry). */
export const ODYSSEY_RELIC_POOL: readonly RelicId[] = [
  'lucky-coin',
  'vitamin-boost',
  'leftovers-aura',
  'swift-feather',
  'guardian-shell',
  'berserker-band',
  'focus-charm',
];

export type OdysseyShopKind = 'balls' | 'heal' | 'relic' | 'item';

export interface OdysseyShopEntry {
  readonly kind: OdysseyShopKind;
  readonly label: string;
  readonly desc: string;
  readonly cost: number;
  /** balls: count · heal: fraction · relic: RelicId · item: engine item id. */
  readonly payload: number | string;
}

/**
 * The wandering trader who appears after every guardian falls. Stock and
 * prices are seeded per wave; prices climb slowly with depth.
 */
export function generateOdysseyShop(
  wave: number,
  seed: string,
  owned: readonly RelicId[] = [],
): OdysseyShopEntry[] {
  const rng = new SeededRng(`${seed}-shop-${wave}`);
  const up = Math.floor(wave * 1.5);
  // Never sell a relic the player already owns; name the relic and the gear on the label.
  const relics = rng.shuffle(ODYSSEY_RELIC_POOL.filter((r) => !owned.includes(r))).slice(0, 2);
  const gear = rng.pick([...ITEM_POOL]);
  const relicEntries: OdysseyShopEntry[] = relics.map((id) => ({
    kind: 'relic',
    label: relicById(id)?.name ?? 'Relic',
    desc: relicById(id)?.blurb ?? 'A run-long boon.',
    cost: 150 + up * 2,
    payload: id,
  }));
  return [
    {
      kind: 'balls',
      label: '3 Poké Balls',
      desc: 'Restock the catching supply.',
      cost: 55 + up,
      payload: 3,
    },
    {
      kind: 'heal',
      label: 'Herbal brew',
      desc: 'The whole team recovers 60% HP.',
      cost: 70 + up,
      payload: 0.6,
    },
    ...relicEntries,
    {
      kind: 'item',
      label: heldItemName(gear),
      desc: 'Held gear — choose who carries it.',
      cost: 95 + up,
      payload: gear,
    },
  ];
}

/* ----------------------------------------------------------------- meta */

export interface OdysseyMeta {
  readonly bestWave: number;
  readonly runs: number;
  /** Species (dex ids) caught at least once — the permanent starter roster. */
  readonly unlocked: readonly number[];
  readonly totalCaught: number;
}

/** Everyone begins with the classic trio + Pikachu. */
export const BASE_STARTERS: readonly number[] = [1, 4, 7, 25];

const KEY = 'odyssey:meta';

export function defaultOdysseyMeta(): OdysseyMeta {
  return { bestWave: 0, runs: 0, unlocked: [], totalCaught: 0 };
}

export function loadOdysseyMeta(): OdysseyMeta {
  const stored = appStore.read<Partial<OdysseyMeta> | null>(KEY, null);
  return { ...defaultOdysseyMeta(), ...(stored && typeof stored === 'object' ? stored : {}) };
}

export function saveOdysseyMeta(meta: OdysseyMeta): void {
  appStore.write(KEY, meta);
}

/** All starter choices: the base roster plus every species ever caught. */
export function starterRoster(meta: OdysseyMeta): number[] {
  return [...new Set([...BASE_STARTERS, ...meta.unlocked])];
}

/** Register a catch (idempotent per species) — returns a fresh meta. */
export function unlockSpecies(meta: OdysseyMeta, dexId: number): OdysseyMeta {
  const next: OdysseyMeta = {
    ...meta,
    unlocked: meta.unlocked.includes(dexId) ? meta.unlocked : [...meta.unlocked, dexId],
    totalCaught: meta.totalCaught + 1,
  };
  saveOdysseyMeta(next);
  return next;
}

/** Fold a finished run into the meta record. */
export function recordOdysseyRun(meta: OdysseyMeta, waveReached: number): OdysseyMeta {
  const next: OdysseyMeta = {
    ...meta,
    bestWave: Math.max(meta.bestWave, waveReached),
    runs: meta.runs + 1,
  };
  saveOdysseyMeta(next);
  return next;
}
