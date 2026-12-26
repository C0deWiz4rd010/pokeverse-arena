/** Safari Expedition: the region data, a run and the progress (docs/safari-contract.md, section 3). */
import type { Trait } from '../../../core/api/trait-index';

export type RegionId =
  | 'kanto'
  | 'johto'
  | 'hoenn'
  | 'sinnoh'
  | 'unova'
  | 'kalos'
  | 'alola'
  | 'galar';

export type Way = 'foot' | 'rod' | 'surf';

/** One species of a way: how often it comes (of about 1000) and its levels. */
export type Spot = readonly [id: number, weight: number, min: number, max: number];

export interface SafariArea {
  readonly id: number;
  /** The place the area belongs to: a run never draws two areas of the same place. */
  readonly loc: number;
  readonly en: string;
  readonly de: string;
  /** Key into {@link SafariRegion.games}. */
  readonly game: string;
  /** Backdrop. */
  readonly place: 'field' | 'cave';
  /** The most common species first; a way without species is empty. */
  readonly ways: Readonly<Record<Way, readonly Spot[]>>;
}

export interface SafariRegion {
  readonly id: RegionId;
  readonly areas: readonly SafariArea[];
  readonly games: Readonly<Record<string, readonly [en: string, de: string]>>;
}

export type Rank = 1 | 2 | 3 | 4 | 5;

/** A caught Pokémon: species, the points it brought, and the id of the area. */
export interface Catch {
  readonly id: number;
  readonly p: number;
  readonly a: number;
}

export interface Meeting {
  readonly id: number;
  readonly level: number;
  /** Balls thrown so far; each one has its own luck. */
  readonly throws: number;
  readonly baited: boolean;
}

/**
 * What the last action brought, for the sentence on screen. `id` is the species, but for 'camp' the
 * number of different species, and 0 for 'scare'. `p` = points won ('caught', 'camp') or lost
 * ('scare'), else 0.
 */
export type Last = {
  readonly t: 'caught' | 'missed' | 'fled' | 'scare' | 'camp';
  readonly id: number;
  readonly p: number;
} | null;

export interface SafariState {
  readonly gen: 1;
  /** Grows with every accepted action. */
  readonly rev: number;
  readonly region: RegionId;
  readonly rank: Rank;
  /** Level of the equipment (0–6) when the run began. */
  readonly kit: number;
  readonly phase: 'trail' | 'meet' | 'end';
  readonly areas: readonly [number, number, number];
  readonly at: 0 | 1 | 2;
  readonly way: Way;
  /** Steps walked: the number of the step that all luck hangs on. */
  readonly walks: number;
  /** Steps left. */
  readonly steps: number;
  readonly balls: number;
  readonly bait: number;
  /** Uses of the binoculars left. */
  readonly looks: number;
  /** The step the binoculars show; 0 = none. */
  readonly lookAt: number;
  /** Chance of a scare at the next step, in per mille. */
  readonly unrest: number;
  readonly scares: number;
  readonly camps: number;
  /** Points that are safe. */
  readonly banked: number;
  /** The backpack: lost in a scare. */
  readonly bag: readonly Catch[];
  /** Safe at camp. */
  readonly done: readonly Catch[];
  readonly meet: Meeting | null;
  readonly last: Last;
}

export type SafariAction =
  | { readonly t: 'walk' | 'ball' | 'bait' | 'camp' | 'look' | 'end' }
  | { readonly t: 'area'; readonly i: 0 | 1 | 2 }
  | { readonly t: 'way'; readonly way: Way };

export interface SafariCtx {
  /** Null while the file of the region is missing: then a run can only be ended. */
  readonly region: SafariRegion | null;
  readonly traits: readonly Trait[];
}

export interface SafariMeta {
  readonly v: 1;
  /** Seed of the last recorded run: the guard against counting it twice. */
  readonly settled: string | null;
  readonly runs: number;
  /** All stars ever earned; they bring the equipment. */
  readonly stars: number;
  /** Most points in one run. */
  readonly best: number;
  /** Highest open rank. */
  readonly rank: Rank;
  /** The rank chosen for free runs. */
  readonly pick: Rank;
  /** Runs with a star and without a scare. */
  readonly calm: number;
  /** The binoculars were used once; until then the way explains them. */
  readonly looked: boolean;
  /** Safari book: area id → species caught there. */
  readonly book: Readonly<Record<string, readonly number[]>>;
  /** Areas whose species were all caught. */
  readonly complete: readonly number[];
}
