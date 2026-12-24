/**
 * The battle backgrounds of the coin shop: scenes of the Adventure at a fixed hour. No drawing code
 * is imported here, because every match reads this file, also without a background.
 */
import type { Scenery } from '../rpg/backdrops';

export type BackgroundId = 'beach' | 'forest' | 'desert' | 'cave' | 'night-mountains' | 'league';

export const BACKGROUNDS: Readonly<
  Record<BackgroundId, { readonly scenery: Scenery; readonly hour: number }>
> = {
  beach: { scenery: 'beach', hour: 12 },
  forest: { scenery: 'forest', hour: 12 },
  desert: { scenery: 'desert', hour: 18 },
  cave: { scenery: 'cave', hour: 12 },
  'night-mountains': { scenery: 'peak', hour: 22 },
  league: { scenery: 'league', hour: 12 },
};

export const BACKGROUND_IDS = Object.keys(BACKGROUNDS) as readonly BackgroundId[];

/** Shop id of the background `id`. */
export function backgroundItem(id: BackgroundId): string {
  return `backdrop:${id}`;
}

/** The background sold under `itemId`, or null for anything this build cannot draw. */
export function backgroundOf(itemId: string | null): BackgroundId | null {
  return BACKGROUND_IDS.find((id) => backgroundItem(id) === itemId) ?? null;
}
