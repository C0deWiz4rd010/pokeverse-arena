/** Data and states for the specs of the Safari: the shipped regions, and a tiny one made up. */
import alola from '../../../../../public/data/safari/alola.json';
import galar from '../../../../../public/data/safari/galar.json';
import hoenn from '../../../../../public/data/safari/hoenn.json';
import johto from '../../../../../public/data/safari/johto.json';
import kalos from '../../../../../public/data/safari/kalos.json';
import kanto from '../../../../../public/data/safari/kanto.json';
import sinnoh from '../../../../../public/data/safari/sinnoh.json';
import unova from '../../../../../public/data/safari/unova.json';
import traitFile from '../../../../../public/data/traits.json';
import { parseSafariRegion } from '../../../core/api/safari-data';
import { parseTraits } from '../../../core/api/trait-index';
import { SAFARI_REGIONS } from './areas';
import { startSafari } from './reduce';
import type { RegionId, SafariArea, SafariCtx, SafariRegion, SafariState, Spot } from './types';

const FILES: Readonly<Record<RegionId, unknown>> = {
  kanto,
  johto,
  hoenn,
  sinnoh,
  unova,
  kalos,
  alola,
  galar,
};

export const TRAITS = parseTraits(traitFile);
export const SHIPPED: readonly SafariRegion[] = SAFARI_REGIONS.map((id) =>
  parseSafariRegion(FILES[id], id),
);

/** Seeds as the page makes them for free runs. */
export const freeSeed = (i: number): string =>
  `safari:free:${(Math.imul(i, 2_654_435_761) >>> 0).toString(36)}`;

/** Species with a capture rate of 255, 190, 45 and 3. */
export const EASY = 16;
export const PIKACHU = 25;
export const BULBASAUR = 1;
export const MEWTWO = 150;

export const spot = (id: number, weight = 500): Spot => [id, weight, 5, 9];

export const areaOf = (
  id: number,
  ways: Partial<SafariArea['ways']>,
  over: Partial<SafariArea> = {},
): SafariArea => ({
  id,
  loc: id,
  en: `Route ${id}`,
  de: `Route ${id}`,
  game: 'crystal',
  place: 'field',
  ways: { foot: [], rod: [], surf: [], ...ways },
  ...over,
});

export const regionOf = (...areas: SafariArea[]): SafariRegion => ({
  id: 'johto',
  areas,
  games: { crystal: ['Crystal', 'Kristall'] },
});

/** Three areas; the drawn order depends on the seed. */
export const TINY = regionOf(
  areaOf(1, { foot: [spot(EASY), spot(PIKACHU)], rod: [spot(BULBASAUR), spot(MEWTWO)] }),
  areaOf(2, { foot: [spot(PIKACHU), spot(BULBASAUR)], surf: [spot(MEWTWO), spot(EASY)] }),
  areaOf(3, { foot: [spot(MEWTWO), spot(PIKACHU)] }),
);
export const CTX: SafariCtx = { region: TINY, traits: TRAITS };

/** A run in {@link TINY} that has come to this point. */
export const stateOf = (over: Partial<SafariState> = {}): SafariState => ({
  ...startSafari('safari:free:test', TINY),
  areas: [1, 2, 3],
  way: 'foot',
  ...over,
});

/** The same with an open meeting. */
export const meeting = (id: number, over: Partial<SafariState> = {}): SafariState =>
  stateOf({
    phase: 'meet',
    walks: 1,
    steps: 20,
    unrest: 20,
    meet: { id, level: 7, throws: 0, baited: false },
    ...over,
  });

/** The first seed with the luck that a test needs. */
export function seedWhere(fits: (seed: string) => boolean): string {
  for (let i = 1; i < 10_000; i++) if (fits(freeSeed(i))) return freeSeed(i);
  throw new Error('no such seed');
}
