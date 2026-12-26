/** Where a boss comes down when it leaps at you: your spot, or the nearest one with room for it. */
import { FOE_RADIUS } from './collide';
import { TILE, along, cos256, sin256 } from './fixed';
import { KIND } from './layout';
import type { RoomSpec } from './types';

const RADIUS = FOE_RADIUS[KIND.snorlax]!;
/** It looks in eight directions, in steps of this length, up to two tiles away. */
const STEP = 128;
const MOST = 2048;

/** Results of {@link findLanding}; read them directly after the call. */
export let landX = 0;
export let landY = 0;

/** Whether a boss with its middle here touches no wall. */
export function bossFits(room: RoomSpec, x: number, y: number): boolean {
  const right = (x + RADIUS) >> 10;
  const bottom = (y + RADIUS) >> 10;
  for (let row = (y - RADIUS) >> 10; row <= bottom; row++) {
    for (let column = (x - RADIUS) >> 10; column <= right; column++) {
      const isInside = row >= 0 && column >= 0 && row < room.h && column < room.w;
      if (isInside && room.solid[row * room.w + column] === 0) continue;
      const dx = x - Math.max(column * TILE, Math.min((column + 1) * TILE, x));
      const dy = y - Math.max(row * TILE, Math.min((row + 1) * TILE, y));
      if (dx * dx + dy * dy < RADIUS * RADIUS) return false;
    }
  }
  return true;
}

/**
 * Finds the place for a leap at (x, y) and leaves it in {@link landX} and {@link landY}. Says whether
 * there is one; in the rooms of the bosses there always is (`boss-landing.spec.ts`).
 */
export function findLanding(room: RoomSpec, x: number, y: number): boolean {
  const nearX = Math.max(TILE + RADIUS, Math.min((room.w - 1) * TILE - RADIUS, x));
  const nearY = Math.max(TILE + RADIUS, Math.min((room.h - 1) * TILE - RADIUS, y));
  landX = nearX;
  landY = nearY;
  if (bossFits(room, nearX, nearY)) return true;
  for (let far = STEP; far <= MOST; far += STEP) {
    for (let turn = 0; turn < 256; turn += 32) {
      landX = nearX + along(far, cos256(turn));
      landY = nearY + along(far, sin256(turn));
      if (bossFits(room, landX, landY)) return true;
    }
  }
  return false;
}
