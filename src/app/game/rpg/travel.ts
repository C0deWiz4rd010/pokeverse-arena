/**
 * The world as places: what the map screen shows, which places are known, and where one may fly.
 * Pure; visits are additive save flags, older saves get theirs derived once from their progress.
 */
import { isDepths } from './depths/ids';
import { MAPS } from './maps';
import { SPECIES_IDS } from './species-ids';
import type { Direction, MapDef, RpgSave } from './rpg-types';

export type PlaceKind = 'town' | 'route' | 'cave';

export interface Place {
  readonly id: string;
  readonly kind: PlaceKind;
  /** Cell on the map screen's grid (5 columns, 3 rows). */
  readonly col: number;
  readonly row: number;
}

/** In the order the story reaches them. */
export const PLACES: readonly Place[] = [
  { id: 'home-town', kind: 'town', col: 0, row: 0 },
  { id: 'route-1', kind: 'route', col: 1, row: 0 },
  { id: 'gym-town', kind: 'town', col: 2, row: 0 },
  { id: 'route-2', kind: 'route', col: 3, row: 0 },
  { id: 'cave', kind: 'cave', col: 4, row: 0 },
  { id: 'stonehollow', kind: 'town', col: 3, row: 1 },
  { id: 'route-3', kind: 'route', col: 2, row: 1 },
  { id: 'sunreach', kind: 'town', col: 1, row: 1 },
  { id: 'route-4', kind: 'route', col: 0, row: 1 },
  { id: 'mistfall', kind: 'town', col: 0, row: 2 },
  { id: 'route-5', kind: 'route', col: 2, row: 2 },
  { id: 'crownspire', kind: 'town', col: 4, row: 2 },
  // side trips come last, so a save from before the map is never credited with them
  { id: 'glimmer-cove', kind: 'route', col: 1, row: 2 },
  { id: 'starfall-crater', kind: 'cave', col: 4, row: 1 },
];

/** The roads between places. */
export const ROADS: readonly (readonly [string, string])[] = [
  ['home-town', 'route-1'],
  ['route-1', 'gym-town'],
  ['gym-town', 'route-2'],
  ['route-2', 'cave'],
  ['route-2', 'stonehollow'],
  ['stonehollow', 'route-3'],
  ['route-3', 'sunreach'],
  ['sunreach', 'route-4'],
  ['route-4', 'mistfall'],
  ['mistfall', 'route-5'],
  ['route-5', 'crownspire'],
  ['route-4', 'glimmer-cove'],
  ['stonehollow', 'starfall-crater'],
];

/** Roads that bend around another place: 'from|to' → waypoints in the map art's pixels. */
export const ROAD_VIA: Readonly<Record<string, readonly (readonly [number, number])[]>> = {
  // below Glimmer Cove, which sits between the two
  'mistfall|route-5': [[60, 184], [136, 184]],
};

const PLACE_IDS = new Set(PLACES.map((p) => p.id));
/** Indoors without a way to the sky: no flying from here. */
const ENCLOSED: ReadonlySet<string> = new Set(['cave', 'gym', 'gym2', 'gym3', 'gym4', 'elite-hall']);

export const visitedFlag = (mapId: string): string => `visited:${mapId}`;
export const centerFlag = (townId: string): string => `center:${townId}`;
/** Set once a save's visits are recorded; saves from before get them derived. */
export const SEEDED_FLAG = 'map:seeded';

/** The buildings (and halls) a place's doors lead into. */
export function interiorsOf(placeId: string): MapDef[] {
  const warps = MAPS[placeId]?.warps ?? [];
  return warps.filter((w) => !PLACE_IDS.has(w.to) && MAPS[w.to]).map((w) => MAPS[w.to]!);
}

/** The place the player is in: interiors belong to the town they were entered from. */
export function placeOf(save: Pick<RpgSave, 'map' | 'doorReturn'>): string {
  // the Crystal Depths lie under the Rocky Cave
  if (isDepths(save.map)) return 'cave';
  if (PLACE_IDS.has(save.map)) return save.map;
  // The Center and the Mart are shared rooms: only the way in tells the town.
  const door = save.doorReturn?.map;
  if (door && PLACE_IDS.has(door) && interiorsOf(door).some((m) => m.id === save.map)) return door;
  return PLACES.find((p) => interiorsOf(p.id).some((m) => m.id === save.map))?.id ?? 'home-town';
}

export function isDiscovered(save: RpgSave, placeId: string): boolean {
  return !!save.flags[visitedFlag(placeId)] || placeOf(save) === placeId;
}

/** Record where the player is now; the same save back when nothing is new. */
export function markVisited(save: RpgSave): RpgSave {
  // a Depths floor is no place of its own: only the cave above it is recorded
  const here = isDepths(save.map) ? [] : [visitedFlag(save.map)];
  const add = [...here, visitedFlag(placeOf(save))].filter((f) => !save.flags[f]);
  if (!add.length) return save;
  return { ...save, flags: { ...save.flags, ...Object.fromEntries(add.map((f) => [f, true])) } };
}

/** After a heal in a Pokémon Center, its town can be flown to. */
export function markCenter(save: RpgSave): RpgSave {
  if (save.map !== 'center') return save;
  const flag = centerFlag(placeOf(save));
  return save.flags[flag] ? save : { ...save, flags: { ...save.flags, [flag]: true } };
}

/** The furthest place a badge proves the player has been to. */
const BADGE_REACH: Readonly<Record<string, string>> = {
  'Hive Badge': 'gym-town',
  'Boulder Badge': 'stonehollow',
  'Knuckle Badge': 'sunreach',
  'Tide Badge': 'mistfall',
};

/** How far along the road (index into {@link PLACES}) a save from before the map has been. */
function reachedIndex(save: RpgSave): number {
  const at = (id: string): number => PLACES.findIndex((p) => p.id === id);
  let far = Math.max(at(placeOf(save)), at(save.respawn.map), ...save.badges.map((b) => at(BADGE_REACH[b] ?? '')), 0);
  for (const place of PLACES) {
    const maps = [MAPS[place.id]!, ...interiorsOf(place.id).filter((m) => m.id !== 'center' && m.id !== 'mart')];
    const flags = maps.flatMap((m) => [
      ...m.npcs.flatMap((n) => (n.trainer ? [n.trainer.flag] : [])),
      ...m.items.map((i) => i.flag),
    ]);
    if (flags.some((f) => save.flags[f])) far = Math.max(far, at(place.id));
  }
  return far;
}

/**
 * Give an older save its visits once: the road is one line with gates, so everything up to the
 * furthest proven place was passed, and those towns' Centers can be flown to.
 */
export function seedVisits(save: RpgSave): RpgSave {
  if (save.flags[SEEDED_FLAG]) return markVisited(save);
  const flags: Record<string, boolean> = { ...save.flags, [SEEDED_FLAG]: true };
  const far = reachedIndex(save);
  // The cave is a side branch: it counts only with proof of its own.
  const inCave = placeOf(save) === 'cave' || !!save.flags['cave-greatball'];
  for (const place of PLACES.slice(0, far + 1)) {
    if (place.kind === 'cave' && !inCave) continue;
    flags[visitedFlag(place.id)] = true;
    // A brand-new adventure has used no Center yet.
    if (place.kind === 'town' && far > 0) flags[centerFlag(place.id)] = true;
  }
  return markVisited({ ...save, flags });
}

/** Where flying to a town lands: in front of its Center's door, or null without a Center. */
export function landingSpot(townId: string): { x: number; y: number; facing: Direction } | null {
  const door = MAPS[townId]?.warps.find((w) => w.to === 'center');
  return door ? { x: door.x, y: door.y + 1, facing: 'down' } : null;
}

export type TravelBlock = 'approach' | 'indoors' | 'unknown' | 'no-center' | 'unused' | 'here';

/** Why flying to `placeId` is not possible now; null when it is. */
export function travelBlock(save: RpgSave, placeId: string, approaching = false): TravelBlock | null {
  if (!isDiscovered(save, placeId)) return 'unknown';
  if (!landingSpot(placeId)) return 'no-center';
  if (!save.flags[centerFlag(placeId)]) return 'unused';
  if (save.map === placeId) return 'here';
  if (approaching) return 'approach';
  return ENCLOSED.has(save.map) || isDepths(save.map) ? 'indoors' : null;
}

export const TRAVEL_BLOCK_TEXT: Readonly<Record<TravelBlock, string>> = {
  approach: 'A Trainer has spotted you — no travelling right now.',
  indoors: 'You cannot take off from in here. Step outside first.',
  unknown: 'You have not been there yet.',
  'no-center': 'There is no Pokémon Center to travel to.',
  unused: 'Heal at its Pokémon Center once to travel there.',
  here: 'You are already here.',
};

/** The save after flying to a town. */
export function travelTo(save: RpgSave, townId: string): RpgSave | null {
  const spot = landingSpot(townId);
  if (!spot || travelBlock(save, townId)) return null;
  return markVisited({ ...save, map: townId, ...spot, flags: { ...save.flags, travelled: true } });
}

/* ----------------------------------------------------------- what lives there */

/** Set when a species was met in the wild after dark. */
export const nightSeenFlag = (species: string): string => `night-seen:${species}`;

/** Which times of day bring a species out: one band, or two that follow each other. */
export type SpeciesTime = 'any' | 'day' | 'night' | 'dawn' | 'dusk' | 'dusk-night' | 'dawn-day' | 'day-dusk';

export interface PlaceSpecies {
  readonly species: string;
  readonly dexId: number;
  readonly state: 'caught' | 'seen' | 'unknown';
  /** Anything but 'any': only then, on this map. */
  readonly time: SpeciesTime;
  readonly water: boolean;
  readonly seenAtNight: boolean;
}

/** When a species' entries of one table let it appear. */
function timeSpan(entries: readonly { readonly time?: string }[]): SpeciesTime {
  if (entries.some((e) => !e.time)) return 'any';
  const bands = (['dawn', 'day', 'dusk', 'night'] as const).filter((band) => entries.some((e) => e.time === band));
  if (bands.length === 1) return bands[0]!;
  const pair = bands.join('-');
  return pair === 'dusk-night' || pair === 'dawn-day' || pair === 'day-dusk' ? pair : 'any';
}

/** The wild species of a place (grass and water), with what the save knows about each. */
export function placeSpecies(save: RpgSave, placeId: string): PlaceSpecies[] {
  const map = MAPS[placeId];
  const out: PlaceSpecies[] = [];
  for (const [zone, water] of [[map?.encounter, false], [map?.fishing, true]] as const) {
    for (const species of new Set(zone?.table.map((e) => e.species))) {
      const dexId = SPECIES_IDS[species] ?? 0;
      out.push({
        species,
        dexId,
        water,
        time: timeSpan(zone!.table.filter((e) => e.species === species)),
        state: save.caught.includes(dexId) ? 'caught' : save.seen.includes(dexId) ? 'seen' : 'unknown',
        seenAtNight: !!save.flags[nightSeenFlag(species)],
      });
    }
  }
  return out;
}

/** Species that only ever turn up after dark, anywhere in the world. */
export function nightOnlySpecies(): string[] {
  const times = new Map<string, Set<string>>();
  for (const map of Object.values(MAPS)) {
    for (const e of [...(map.encounter?.table ?? []), ...(map.fishing?.table ?? [])]) {
      const set = times.get(e.species) ?? new Set<string>();
      set.add(e.time ?? 'any');
      times.set(e.species, set);
    }
  }
  return [...times].filter(([, t]) => t.size === 1 && t.has('night')).map(([s]) => s).sort();
}
