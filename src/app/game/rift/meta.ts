/**
 * What Rift Hunter keeps between runs (`docs/rift-contract.md`, sections 8 and 12), and how it is
 * repaired: every field on its own, so that a damaged one costs nothing but itself. Pages that only
 * want to show a number read this file, so it needs no room, wave or card.
 */
import { asCount, isRecord, type Guard } from '../../core/storage/guards';
import { BOON_IDS } from './boons';
import { BOSSES, FOES, KITS } from './data/kits';
import { ITEM_IDS } from './items';
import { ROOMS } from './map';
import { RISKS } from './risk';
import type { BoonId, BossId, ItemId, Perks, RiskLevel } from './types';

/** Runs whose shards are counted already; the oldest drops out. */
export const SETTLED_MOST = 16;
/** Far more than anybody can earn or spend; the limit only keeps broken numbers out. */
export const SHARDS_MOST = 1_000_000;
/**
 * Real seeds have about 14 characters. A run with a longer one could not be kept in `settled` and
 * would count again and again, so `rift.service.ts` takes it for no run at all.
 */
export const SEED_MOST = 100;

/** What you have met so far, for the collector's book (D-10): ids only, each once. */
export interface RiftSeen {
  /** Those that lay on the table, also when you took another card. */
  readonly boons: readonly BoonId[];
  readonly items: readonly ItemId[];
  /** Dex numbers. */
  readonly foes: readonly number[];
  readonly bosses: readonly BossId[];
}

/** What the camp has given you, see `camp.ts`. */
export interface RiftCamp extends Pick<Perks, 'hp' | 'rerolls' | 'sparks'> {
  /** Dex numbers of the Pokémon that came on top of the six free ones. */
  readonly heroes: readonly number[];
  /** Numbers of the item packs, 1 and 2. */
  readonly packs: readonly number[];
}

export interface RiftMeta {
  readonly v: 1;
  /** Seeds of the last runs that were counted, the newest last: no run counts twice. */
  readonly settled: readonly string[];
  /** Rift shards you own now. */
  readonly shards: number;
  readonly runs: number;
  readonly wins: number;
  /** The farthest room you were in, 1 to 15; 0 = no run is over yet. */
  readonly best: number;
  /** Who you played with the last time. */
  readonly last: number | null;
  /** With whom you have won at least once. */
  readonly won: readonly number[];
  /** The highest level of risk that is open. */
  readonly risk: RiskLevel;
  readonly seen: RiftSeen;
  readonly camp: RiftCamp;
}

export const EMPTY_RIFT_META: RiftMeta = {
  v: 1,
  settled: [],
  shards: 0,
  runs: 0,
  wins: 0,
  best: 0,
  last: null,
  won: [],
  risk: 0,
  seen: { boons: [], items: [], foes: [], bosses: [] },
  camp: { hp: 0, rerolls: 0, sparks: 0, heroes: [], packs: [] },
};

const HEROES = KITS.map(({ species }) => species);
/** Playable from the start, in the order in which they are offered. */
export const FREE_HEROES: readonly number[] = KITS.filter(({ free }) => free).map(
  ({ species }) => species,
);
/** Those you get in the camp. */
export const CAMP_HEROES: readonly number[] = HEROES.filter(
  (species) => !FREE_HEROES.includes(species),
);
const FOE_SPECIES = FOES.map(({ species }) => species);
const BOSS_IDS = BOSSES.map(({ slug }) => slug);
export const PACKS = [1, 2] as const;
const LEVELS = [0, 1, 2, 3] as const;

const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});
const upTo = (value: unknown, most: number): number => {
  const n = asCount(value) ?? 0;
  return n > most ? 0 : n;
};
/** Those of `known` that are in the save, in the order of `known`. */
const among = <T>(known: readonly T[], value: unknown): readonly T[] =>
  Array.isArray(value) ? known.filter((one) => (value as unknown[]).includes(one)) : [];
const level = (value: unknown): (typeof LEVELS)[number] => LEVELS.find((one) => one === value) ?? 0;

function asSettled(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return [];
  const seeds = (value as unknown[]).filter(
    (seed): seed is string => typeof seed === 'string' && seed.length <= SEED_MOST,
  );
  return newestOf([...new Set(seeds)]);
}

/** As in `daily.ts`, which would bring the rules of a run along; the seed of a free run has no dash. */
export const isDailySeed = (seed: string): boolean => seed.startsWith('rift-');

/**
 * The newest {@link SETTLED_MOST} seeds, and always that of the last Daily Run: it lies in a slot of its
 * own, so many free runs can come to their end before its result is read, and it must not count again.
 */
export function newestOf(seeds: readonly string[]): readonly string[] {
  const newest = seeds.slice(-SETTLED_MOST);
  const day = seeds.filter(isDailySeed).at(-1);
  return day === undefined || newest.includes(day) ? newest : [day, ...newest.slice(1)];
}

export const asRiftMeta: Guard<RiftMeta> = (raw) => {
  if (!isRecord(raw) || raw['v'] !== 1) return undefined;
  const wins = upTo(raw['wins'], SHARDS_MOST);
  const seen = record(raw['seen']);
  const camp = record(raw['camp']);
  return {
    v: 1,
    settled: asSettled(raw['settled']),
    shards: upTo(raw['shards'], SHARDS_MOST),
    // Nobody has won more often than played.
    runs: Math.max(wins, upTo(raw['runs'], SHARDS_MOST)),
    wins,
    best: upTo(raw['best'], ROOMS),
    last: HEROES.find((one) => one === raw['last']) ?? null,
    won: among(HEROES, raw['won']),
    // A save from before the levels: whoever has won, did so at level 0.
    risk: RISKS.find((one) => one === raw['risk']) ?? (wins > 0 ? 1 : 0),
    seen: {
      boons: among(BOON_IDS, seen['boons']),
      items: among(ITEM_IDS, seen['items']),
      foes: among(FOE_SPECIES, seen['foes']),
      bosses: among(BOSS_IDS, seen['bosses']),
    },
    camp: {
      hp: level(camp['hp']),
      rerolls: level(camp['rerolls']),
      sparks: level(camp['sparks']),
      heroes: among(CAMP_HEROES, camp['heroes']),
      packs: among(PACKS, camp['packs']),
    },
  };
};
