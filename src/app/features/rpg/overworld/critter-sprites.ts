import { ANIMALS } from '../../../game/rpg/cast';
import { CRITTERS, critterAt, critterLoop, type Critter } from '../../../game/rpg/critters';
import type { MapDef } from '../../../game/rpg/rpg-types';
import { TILE_PX, type Rect } from './atlas';

export const ANIMAL_ROW = 18;

export interface CritterState {
  readonly critter: Critter;
  readonly loop: readonly (readonly [number, number])[];
}

export function crittersOf(map: MapDef): CritterState[] {
  return (CRITTERS[map.id] ?? []).map((critter) => ({ critter, loop: critterLoop(map, critter) }));
}

/** What to draw for a critter `time` seconds in: the sheet rectangle and the feet's place (map px). */
export function critterFrame(c: CritterState, time: number): { rect: Rect; x: number; y: number; lift: number; right: boolean } {
  const pose = critterAt(c.loop, c.critter.kind, time);
  const row = ANIMALS.findIndex(([k]) => k === c.critter.kind);
  const w = ANIMALS[row]![2];
  return {
    rect: { x: pose.frame * w, y: row * ANIMAL_ROW, w, h: ANIMAL_ROW },
    x: Math.round((pose.x + 0.5) * TILE_PX),
    y: Math.round((pose.y + 1) * TILE_PX),
    lift: pose.lift,
    right: pose.right,
  };
}
