/** Regions and areas: which region a day has, and the three areas of a run. */
import { streamRng } from '../../../core/utils/rng';
import type { RegionId, SafariArea, SafariRegion, Way } from './types';

/** In the order of the days; Paldea has no encounter data. */
export const SAFARI_REGIONS: readonly RegionId[] = [
  'kanto',
  'johto',
  'hoenn',
  'sinnoh',
  'unova',
  'kalos',
  'alola',
  'galar',
];

export const WAYS: readonly Way[] = ['foot', 'rod', 'surf'];

const DAY_MS = 86_400_000;

/** The region of a UTC day ('YYYY-MM-DD'): every region comes once in 8 days. */
export function dailyRegion(day: string): RegionId {
  const n = Math.floor(Date.parse(day) / DAY_MS);
  return SAFARI_REGIONS[(n * 3) % SAFARI_REGIONS.length]!;
}

/** The ways of an area where somebody lives. */
export const waysOf = (area: SafariArea): Way[] => WAYS.filter((way) => area.ways[way].length > 0);

/** Every species of an area, whatever the way. */
export const speciesOf = (area: SafariArea): number[] => [
  ...new Set(WAYS.flatMap((way) => area.ways[way].map(([id]) => id))),
];

export type AreaTrio = readonly [SafariArea, SafariArea, SafariArea];

/**
 * The three areas of a run, all of different places. At least one has two ways, so that there is
 * always a way to choose.
 */
export function drawAreas(seed: string, region: SafariRegion): AreaTrio {
  const order = streamRng(seed, 'areas', 0).shuffle(region.areas);
  const trio: SafariArea[] = [];
  const isNew = (area: SafariArea) => !trio.some((other) => other.loc === area.loc);
  for (const area of order) if (trio.length < 3 && isNew(area)) trio.push(area);
  if (!trio.some((area) => waysOf(area).length > 1)) {
    const third = trio.pop()!;
    trio.push(order.find((area) => waysOf(area).length > 1 && isNew(area)) ?? third);
  }
  // The parser of the region refuses files with fewer than three places.
  return trio as unknown as AreaTrio;
}
