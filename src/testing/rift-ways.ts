/** What the bots of Rift Hunter know about walking: where a way leads and what announces a hit. */
import { OWNER, RIFT_SHAPE } from '../app/game/rift/codes';
import { HERO_RADIUS } from '../app/game/rift/collide';
import { along, cos256, idiv, sin256 } from '../app/game/rift/fixed';
import { walkSpeed } from '../app/game/rift/hero';
import { isClear } from '../app/game/rift/steer';
import { H, type World } from '../app/game/rift/world';

/** Directions a bot can choose from. */
export const WAYS = 16;
export const STAND = -1;

export const angleOf = (way: number): number => way * (256 / WAYS);

/** Units per tick, slowed down or not. */
export function pace({ h, hero }: World): number {
  return idiv(walkSpeed(hero.stats.speed) * (100 - h[H.slowPct]!), 100);
}

/** Whether the way is free for so many units. */
export function isOpen({ h, room }: World, way: number, length: number): boolean {
  return isClear(room, h[H.x]!, h[H.y]!, angleOf(way), length, HERO_RADIUS);
}

/** Where you are after walking `way` for some units, walls not counted. */
export function placeAfter({ h }: World, way: number, length: number): readonly [number, number] {
  if (way === STAND) return [h[H.x]!, h[H.y]!];
  const angle = angleOf(way);
  return [h[H.x]! + along(length, cos256(angle)), h[H.y]! + along(length, sin256(angle))];
}

/** Whether place `i` of the pool is an attack of a foe that has not hit yet. */
export function isWarning({ area }: World, i: number): boolean {
  return (
    area.shape[i] !== 0 &&
    area.shape[i] !== RIFT_SHAPE &&
    area.owner[i] === OWNER.foe &&
    area.windup[i]! > 0
  );
}
