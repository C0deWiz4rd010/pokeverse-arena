import { InjectionToken } from '@angular/core';
import type { RegionId, SafariArea, SafariRegion, Spot } from '../../game/modes/safari/types';
import { isNationalDexId } from '../utils/dex';

const TIMEOUT_MS = 8000;
/** A run draws three areas, never two of the same place. */
const MIN_PLACES = 3;
const MAX_LEVEL = 100;

/** Where a region lives (built by tools/gen-safari.mjs). */
export const safariPath = (id: RegionId): string => `data/safari/${id}.json`;

const fail = () => new Error('safari data: unexpected format');

const list = (value: unknown): unknown[] => {
  if (!Array.isArray(value)) throw fail();
  return value;
};

const int = (value: unknown, min: number, max = Number.MAX_SAFE_INTEGER): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw fail();
  }
  return value;
};

const word = (value: unknown): string => {
  if (typeof value !== 'string' || !value) throw fail();
  return value;
};

const record = (value: unknown): Record<string, unknown> => {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw fail();
  return value as Record<string, unknown>;
};

function parseSpot(value: unknown): Spot {
  const [id, weight, min, max, ...rest] = list(value);
  if (rest.length || !isNationalDexId(int(id, 1))) throw fail();
  const low = int(min, 1, MAX_LEVEL);
  return [int(id, 1), int(weight, 1), low, int(max, low, MAX_LEVEL)];
}

/** The species of one way: none, or at least two different ones. */
function parseWay(value: unknown): Spot[] {
  const spots = list(value).map(parseSpot);
  const species = new Set(spots.map(([id]) => id));
  if (spots.length === 1 || species.size !== spots.length) throw fail();
  return spots;
}

function parseArea(value: unknown, games: SafariRegion['games']): SafariArea {
  const row = record(value);
  const game = word(row['game']);
  const place = row['place'];
  const ways = {
    foot: parseWay(row['foot']),
    rod: parseWay(row['rod']),
    surf: parseWay(row['surf']),
  };
  if (!Object.hasOwn(games, game) || (place !== 'field' && place !== 'cave')) throw fail();
  if (!Object.values(ways).some((spots) => spots.length)) throw fail();
  return {
    id: int(row['id'], 1),
    loc: int(row['loc'], 1),
    en: word(row['en']),
    de: word(row['de']),
    game,
    place,
    ways,
  };
}

/** Validate a region file and decode it; throws on anything unexpected or incomplete. */
export function parseSafariRegion(raw: unknown, id: RegionId): SafariRegion {
  const file = record(raw);
  if (file['v'] !== 1) throw fail();
  const games = Object.fromEntries(
    Object.entries(record(file['games'])).map(([slug, names]) => {
      const [en, de] = list(names);
      return [slug, [word(en), word(de)] as const];
    }),
  );
  const areas = list(file['areas']).map((area) => parseArea(area, games));
  if (new Set(areas.map((area) => area.id)).size !== areas.length) throw fail();
  if (new Set(areas.map((area) => area.loc)).size < MIN_PLACES) throw fail();
  return { id, areas, games };
}

const urlOf = (id: RegionId): string =>
  new URL(safariPath(id), typeof document !== 'undefined' ? document.baseURI : '/').href;

/** Fetch and validate a region (same origin; the service worker keeps it after the first use). */
export async function fetchSafariRegion(id: RegionId): Promise<SafariRegion> {
  const res = await fetch(urlOf(id), { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`safari data: HTTP ${res.status}`);
  return parseSafariRegion(await res.json(), id);
}

/** Whether the service worker already has a region, so it opens offline. Never throws. */
export async function isKept(id: RegionId): Promise<boolean> {
  // Without a secure context there is no `caches`; a blocked storage makes it reject.
  if (typeof caches === 'undefined') return false;
  try {
    return (await caches.match(urlOf(id))) !== undefined;
  } catch {
    return false;
  }
}

/** Loads one region (swap it in specs). */
export const SAFARI_LOADER = new InjectionToken<(id: RegionId) => Promise<SafariRegion>>(
  'SAFARI_LOADER',
  { providedIn: 'root', factory: () => fetchSafariRegion },
);
