/**
 * What the Safari book holds, region by region, without the files of the regions: the travel board
 * shows it for all eight at once, and most of them were never loaded. `atlas.spec.ts` compares the
 * numbers with the shipped files.
 */
import { SAFARI_REGIONS } from './areas';
import type { RegionId, SafariMeta } from './types';

/** The area ids of a region lie together, but for a few that the source added later. */
const RANGES: readonly (readonly [first: number, last: number, region: RegionId])[] = [
  [1, 183, 'sinnoh'],
  [187, 255, 'johto'],
  [258, 262, 'kanto'],
  [263, 273, 'johto'],
  [276, 277, 'kanto'],
  [286, 286, 'johto'],
  [287, 315, 'kanto'],
  [316, 316, 'johto'],
  [318, 348, 'kanto'],
  [382, 436, 'hoenn'],
  [495, 563, 'kanto'],
  [577, 707, 'unova'],
  [709, 760, 'kalos'],
  [816, 824, 'johto'],
  [843, 944, 'galar'],
  [1035, 1152, 'alola'],
  [1366, 1369, 'galar'],
];

/** How much there is to find. */
export const ATLAS: Readonly<
  Record<RegionId, { readonly areas: number; readonly species: number }>
> = {
  kanto: { areas: 68, species: 135 },
  johto: { areas: 41, species: 112 },
  hoenn: { areas: 18, species: 85 },
  sinnoh: { areas: 65, species: 134 },
  unova: { areas: 63, species: 241 },
  kalos: { areas: 32, species: 190 },
  alola: { areas: 38, species: 136 },
  galar: { areas: 62, species: 376 },
};
/** Of all regions together; many live in more than one. */
export const ATLAS_SPECIES = 612;
export const ATLAS_AREAS = 387;

/** Null for an area that no shipped file has. */
export const regionOfArea = (id: number): RegionId | null =>
  RANGES.find(([first, last]) => id >= first && id <= last)?.[2] ?? null;

export interface BookCount {
  /** Different species caught there. */
  readonly species: number;
  /** Areas whose species were all caught. */
  readonly complete: number;
}

export interface BookCounts extends BookCount {
  readonly regions: Readonly<Record<RegionId, BookCount>>;
}

/** How full the Safari book is. A save with more than there is counts as full. */
export function countBook({ book, complete }: Pick<SafariMeta, 'book' | 'complete'>): BookCounts {
  const all = new Set<number>();
  const own = new Map<RegionId, Set<number>>(SAFARI_REGIONS.map((id) => [id, new Set()]));
  for (const [area, ids] of Object.entries(book)) {
    const region = regionOfArea(Number(area));
    if (!region) continue;
    for (const id of ids) {
      all.add(id);
      own.get(region)!.add(id);
    }
  }
  const full = complete.map(regionOfArea);
  const regions = Object.fromEntries(
    SAFARI_REGIONS.map((id) => [
      id,
      {
        species: Math.min(ATLAS[id].species, own.get(id)!.size),
        complete: Math.min(ATLAS[id].areas, full.filter((one) => one === id).length),
      },
    ]),
  ) as Record<RegionId, BookCount>;
  return {
    species: Math.min(ATLAS_SPECIES, all.size),
    complete: SAFARI_REGIONS.reduce((sum, id) => sum + regions[id].complete, 0),
    regions,
  };
}
