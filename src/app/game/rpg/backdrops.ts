/**
 * Battle backdrops: where the fight happens (map), when (hour) and how it started (fishing) decide
 * the picture layers, the ground under both fighters and the light. Pure; `pv-battle-backdrop`
 * only draws the result.
 */
import { battleScene, type BattlePrecip } from './battle-scene';
import { floorOf, isDepths } from './depths/ids';
import type { MapDef } from './rpg-types';
import { dayGrade, timeOfDay, type TimeOfDay } from './time';

export type BackdropImage = 'beach' | 'cave-entrance' | 'cave' | 'desert' | 'mountains';

/** Native pixel size of the pictures under `rpg/backdrops/` that a scene uses. */
export const BACKDROP_SIZE: Readonly<Record<BackdropImage, readonly [number, number]>> = {
  beach: [205, 122],
  'cave-entrance': [256, 150],
  cave: [169, 98],
  desert: [65, 36],
  mountains: [56, 31],
};

export interface BackdropLayer {
  readonly image: BackdropImage;
  /** `cover` fills the field; `loop` repeats sideways along the horizon and may drift. */
  readonly mode: 'cover' | 'loop';
  /** Loop only: distance of the layer's lower edge from the bottom of the field, in percent. */
  readonly bottom?: number;
}

export type Ground = 'grass' | 'forest' | 'sand' | 'rock' | 'snow' | 'marsh' | 'water' | 'wood' | 'court' | 'carpet' | 'stone';

/** `open` is outdoors (sky, trees, pictures); the others are rooms drawn in CSS. */
export type BackdropKind = 'open' | 'room' | 'gym' | 'league';

export type Scenery = 'meadow' | 'forest' | 'cave-mouth' | 'cave' | 'highland' | 'desert' | 'beach' | 'marsh' | 'peak' | 'city' | 'crater' | 'depths' | 'room' | 'gym' | 'league' | 'water';

interface Place {
  readonly scenery: Scenery;
  /** Gym floor and banner colour. */
  readonly accent?: string;
}

/** Every map of the Adventure has its own entry (spec-checked against the map registry). */
export const PLACES: Readonly<Record<string, Place>> = {
  'player-home': { scenery: 'room' },
  'home-town': { scenery: 'meadow' },
  center: { scenery: 'room' },
  mart: { scenery: 'room' },
  lab: { scenery: 'room' },
  'route-1': { scenery: 'forest' },
  'gym-town': { scenery: 'meadow' },
  gym: { scenery: 'gym', accent: '#7cae3c' },
  'route-2': { scenery: 'cave-mouth' },
  cave: { scenery: 'cave' },
  stonehollow: { scenery: 'highland' },
  gym2: { scenery: 'gym', accent: '#b08a55' },
  'route-3': { scenery: 'desert' },
  sunreach: { scenery: 'beach' },
  gym3: { scenery: 'gym', accent: '#e0703a' },
  'route-4': { scenery: 'marsh' },
  mistfall: { scenery: 'beach' },
  gym4: { scenery: 'gym', accent: '#3d8fd6' },
  'route-5': { scenery: 'peak' },
  crownspire: { scenery: 'city' },
  'elite-hall': { scenery: 'league' },
  'glimmer-cove': { scenery: 'beach' },
  'starfall-crater': { scenery: 'crater' },
};

export interface Backdrop {
  /** Scenery name, for styling and tests. */
  readonly key: Scenery;
  readonly kind: BackdropKind;
  readonly layers: readonly BackdropLayer[];
  /** A graded sky behind everything; its colours follow `light`. */
  readonly sky: boolean;
  /** Tree rows drawn from the overworld's art. */
  readonly trees: boolean;
  readonly ground: Ground;
  /** Draw a ground band below the horizon (scenes without a full picture need one). */
  readonly floor: boolean;
  readonly accent?: string;
  readonly weather: BattlePrecip;
  readonly light: TimeOfDay;
  /** The overworld's colour grade for this hour (alpha 0 indoors and underground). */
  readonly tint: { readonly color: string; readonly alpha: number };
}

interface Look {
  readonly kind?: BackdropKind;
  readonly layers: readonly BackdropLayer[];
  readonly ground: Ground;
  readonly floor?: boolean;
  readonly sky?: boolean;
  readonly trees?: boolean;
  /** No sky: no daylight, no weather. */
  readonly enclosed?: boolean;
  /** A fixed colour grade where there is no daylight. */
  readonly grade?: { readonly color: number; readonly alpha: number };
}

const MOUNTAINS: BackdropLayer = { image: 'mountains', mode: 'loop', bottom: 34 };
const picture = (image: BackdropImage): BackdropLayer => ({ image, mode: 'cover' });

const LOOKS: Readonly<Record<Scenery, Look>> = {
  meadow: { layers: [MOUNTAINS], sky: true, ground: 'grass', floor: true },
  forest: { layers: [], sky: true, trees: true, ground: 'forest', floor: true },
  'cave-mouth': { layers: [picture('cave-entrance')], ground: 'rock' },
  cave: { layers: [picture('cave')], ground: 'rock', enclosed: true },
  highland: { layers: [MOUNTAINS], sky: true, ground: 'snow', floor: true },
  desert: { layers: [{ image: 'desert', mode: 'loop', bottom: 28 }], sky: true, ground: 'sand', floor: true },
  beach: { layers: [picture('beach')], ground: 'sand' },
  water: { layers: [picture('beach')], ground: 'water' },
  marsh: { layers: [], sky: true, trees: true, ground: 'marsh', floor: true },
  peak: { layers: [MOUNTAINS], sky: true, ground: 'snow', floor: true },
  city: { layers: [MOUNTAINS], sky: true, ground: 'stone', floor: true },
  crater: { layers: [MOUNTAINS], sky: true, ground: 'rock', floor: true },
  depths: { layers: [picture('cave')], ground: 'rock', enclosed: true, grade: { color: 0x4a5cd0, alpha: 0.35 } },
  room: { kind: 'room', layers: [], ground: 'wood', enclosed: true },
  gym: { kind: 'gym', layers: [], ground: 'court', enclosed: true },
  league: { kind: 'league', layers: [], ground: 'carpet', enclosed: true },
};

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

function sceneAt({ scenery, accent }: Place, hour: number, weather: BattlePrecip): Backdrop {
  const look = LOOKS[scenery];
  const grade = look.enclosed ? look.grade ?? { color: 0xffffff, alpha: 0 } : dayGrade(hour);
  return {
    key: scenery,
    kind: look.kind ?? 'open',
    layers: look.layers,
    sky: !!look.sky,
    trees: !!look.trees,
    ground: look.ground,
    floor: !!look.floor,
    accent,
    weather: look.enclosed ? 'none' : weather,
    light: look.enclosed ? 'day' : timeOfDay(Math.floor(hour)),
    tint: { color: hex(grade.color), alpha: Math.round(grade.alpha * 100) / 100 },
  };
}

/** A scene without a map, always in dry weather (the coin shop's battle backgrounds). */
export function sceneryBackdrop(scenery: Scenery, hour: number): Backdrop {
  return sceneAt({ scenery }, hour, 'none');
}

/** `hour` may carry minutes as a fraction, like the overworld's light. */
export function backdropFor(
  map: Pick<MapDef, 'id' | 'outdoor' | 'weather' | 'encounter'> | null | undefined,
  hour: number,
  fishing = false,
): Backdrop {
  const depths = !!map && isDepths(map.id);
  const place: Place = depths
    ? { scenery: 'depths' }
    : fishing
      ? { scenery: 'water' }
      : (map && PLACES[map.id]) || { scenery: 'meadow' };
  const scene = sceneAt(place, hour, battleScene(map, 'day', fishing).weather);
  // every fifth floor is a Warden's arena: a shade deeper
  return depths && floorOf(map.id) % 5 === 0 ? { ...scene, tint: { ...scene.tint, alpha: 0.45 } } : scene;
}
