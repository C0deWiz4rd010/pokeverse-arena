/** Which of the passing effects the place chip names. Pure. */
import { mealOf } from '../../../game/rpg/cooking';
import { isDepths } from '../../../game/rpg/depths/ids';
import { outbreakOn } from '../../../game/rpg/outbreak';
import type { RpgSave } from '../../../game/rpg/rpg-types';

export interface HudChips {
  /** The camp dish in effect (English name). */
  readonly meal: string | null;
  /** The species breaking out on this map today. */
  readonly outbreak: string | null;
  readonly depths: { readonly floor: number; readonly shards: number } | null;
}

export function hudChips(save: RpgSave | null, mapId: string | undefined, day: string): HudChips {
  if (!save || !mapId) return { meal: null, outbreak: null, depths: null };
  const run = isDepths(mapId) ? save.depths?.run : undefined;
  return {
    meal: mealOf(save)?.name ?? null,
    outbreak: outbreakOn(save, mapId, day)?.species ?? null,
    depths: run ? { floor: run.floor, shards: run.shards } : null,
  };
}
