/**
 * How the figure of a boss moves: it grows out of its rift, crouches before a leap and flies through
 * the air. Plain numbers, so that they can be tested without a screen. Its shadow stays on the
 * ground, because that and the circle say where it is.
 */
import { LEAP } from '../../../game/rift/bosses';
import { isLeap } from '../../../game/rift/boss-patterns';
import { FOE_STATE } from '../../../game/rift/codes';
import type { World } from '../../../game/rift/world';

/** Art pixels at the highest point; much less in calm motion. */
const HIGHEST = 44;
const CALM_HIGHEST = 14;
/** Ticks in which it crouches before it leaps, and how much flatter it gets. */
const CROUCH = 20;
const FLATTER = 0.2;
export const GROW_MS = 420;

/** 0 on the ground, 1 at the highest point of a leap. */
export function airOf({ foe }: World, i: number, alpha: number): number {
  if (foe.state[i] !== FOE_STATE.leaping) return 0;
  // `t` runs from LEAP - 1 down to 1; in the tick after that it has landed.
  const done = (LEAP - 1 - foe.t[i]! + alpha) / (LEAP - 1);
  return Math.sin(Math.PI * Math.min(1, done));
}

export function liftOf(air: number, calm: boolean): number {
  return air * (calm ? CALM_HIGHEST : HIGHEST);
}

/** 0 = stands upright, 1 = is about to leap. */
export function crouchOf({ foe }: World, i: number, alpha: number): number {
  if (foe.state[i] !== FOE_STATE.warning || !isLeap(foe.pattern[i]!)) return 0;
  return Math.max(0, Math.min(1, (LEAP + CROUCH - foe.t[i]! + alpha) / CROUCH));
}

/** Height of the figure in parts of its usual one; the width does the opposite. */
export function squashOf(crouch: number, air: number): number {
  return 1 - crouch * FLATTER + air * 0.12;
}

/** Size of somebody who stepped out of a rift `ms` ago: a little too large before it settles. */
export function grownOf(ms: number): number {
  if (ms >= GROW_MS) return 1;
  const left = 1 - ms / GROW_MS;
  return 1 - left * left * (2.7 * left - 1.7);
}
