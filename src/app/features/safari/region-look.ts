import type { RegionId } from '../../game/modes/safari/types';

/** Who waves from the picture of a region (they live there), and the colour of its sky. */
export const REGION_LOOK: Readonly<Record<RegionId, readonly [mon: number, sky: string]>> = {
  kanto: [25, '#4c9fdc'],
  johto: [163, '#7a5fc0'],
  hoenn: [278, '#1f9fb8'],
  sinnoh: [399, '#5b7fc4'],
  unova: [506, '#c06a3f'],
  kalos: [661, '#c75f8f'],
  alola: [731, '#d98a2b'],
  galar: [831, '#4f9a5c'],
};
