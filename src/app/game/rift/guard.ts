/** What a foe has between you and its HP: the front of a guard and the shield of an elite. */
import { EV, emit } from './events';
import { headingOf } from './fixed';
import { angleBetween } from './geometry';
import { H, KIND, type World } from './layout';
import { isStopped } from './status';

/** What the front of a guard lets through, in percent. */
export const FRONT_PCT = 40;
/** Half of what its front covers, in 1/256 turn: exactly where its own blow goes. */
const FRONT_HALF = 32;

/**
 * Whether foe `i` is a guard that looks at you. Like a push it counts from where you stand, not
 * from where the attack comes, so that you can see beforehand what will happen. It looks at you
 * while it walks, but not while it swings: then you can get around it.
 */
export function isFrontal(w: World, i: number): boolean {
  const { h, foe } = w;
  if (foe.kind[i] !== KIND.guard || isStopped(w, i)) return false;
  const toYou = headingOf(h[H.x]! - foe.x[i]!, h[H.y]! - foe.y[i]!);
  return Math.abs(angleBetween(toYou, foe.heading[i]!)) <= FRONT_HALF;
}

/** The shield takes what it can; returns what is left for the HP. */
export function pierceShield(w: World, i: number, damage: number): number {
  const { foe } = w;
  const blocked = Math.min(foe.shield[i]!, damage);
  if (blocked === 0) return damage;
  foe.shield[i] = foe.shield[i]! - blocked;
  emit(w, EV.block, i, blocked);
  return damage - blocked;
}
