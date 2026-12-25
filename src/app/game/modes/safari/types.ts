/** Safari Expedition: the shape of the region data (docs/safari-contract.md, section 3). */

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
