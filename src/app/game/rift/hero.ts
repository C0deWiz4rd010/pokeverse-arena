/** Your Pokémon: walking and dodging. */
import { HERO_RADIUS, moveCircle } from './collide';
import { along, cos256, headingOf, idiv, sin256 } from './fixed';
import { EV, YOU, emit } from './events';
import { dodgeGifts } from './gift-casts';
import { DODGE_SPEED, DODGE_TICKS } from './hero-pace';
import { DODGE, angleOf, clearPress, isMoving, isWaiting } from './input';
import { FOE_CAP, H, type World } from './layout';

export { DODGE_SPEED, DODGE_TICKS };
/** Nothing hurts in the first ticks of a dodge. */
export const DODGE_SAFE_TICKS = 9;
/** From one start to the next. */
export const DODGE_COOLDOWN = 54;

/** Units per tick of a dash, less than your radius. How far it goes is decided by `attack.ts`. */
export const DASH_SPEED = 256;

/** Units per tick for a speed stat of 70–140: 4.4 to 6 tiles per second. */
export function walkSpeed(stat: number): number {
  return 75 + idiv((stat - 70) * 27, 70);
}

/** Countdowns of the header that lose one per tick until they are 0. */
const TIMERS = [
  H.dodgeT,
  H.dodgeCd,
  H.dashT,
  H.invulnT,
  H.castT,
  H.cd0,
  H.cd1,
  H.cd2,
  H.cd3,
  H.perfectCd,
  H.burnT,
  H.poisonT,
  H.slowT,
  H.chillT,
  H.streakT,
  H.dodgeGiftT,
];

export function runHeroTimers(h: Int32Array): void {
  for (let i = 0; i < TIMERS.length; i++) {
    const at = TIMERS[i]!;
    if (h[at]! > 0) h[at] = h[at]! - 1;
  }
}

/** Decides what you do in this tick. Nothing moves yet. */
export function steerHero(w: World, input: number): void {
  const { h } = w;
  if (h[H.dodgeT]! > 0) return;
  if (isMoving(input) && h[H.dashT] === 0) h[H.heading] = angleOf(input);
  if (h[H.dodgeCd] === 0 && isWaiting(h, DODGE)) startDodge(w, input);
}

function startDodge(w: World, input: number): void {
  const { h } = w;
  clearPress(h, DODGE);
  h[H.moveH] = isMoving(input) ? angleOf(input) : awayFromFoes(w);
  h[H.dodgeT] = DODGE_TICKS;
  h[H.dodgeCd] = DODGE_COOLDOWN;
  // A longer protection after a hit stays.
  h[H.invulnT] = Math.max(h[H.invulnT]!, DODGE_SAFE_TICKS);
  // It breaks off a wind-up, which then costs nothing, and a dash, which shares `moveH`.
  h[H.castSlot] = h[H.castT] = h[H.dashT] = 0;
  emit(w, EV.dodge, YOU, h[H.moveH]!);
  dodgeGifts(w, h[H.moveH]!);
}

/** Away from the nearest foe (the lower index on a tie); without one, wherever you look. */
function awayFromFoes(w: World): number {
  const { h, foe } = w;
  const x = h[H.x]!;
  const y = h[H.y]!;
  let nearest = 0;
  let angle = h[H.heading]!;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const dx = x - foe.x[i]!;
    const dy = y - foe.y[i]!;
    const square = dx * dx + dy * dy;
    // On the very same spot there is no "away".
    if (square === 0 || (nearest > 0 && square >= nearest)) continue;
    nearest = square;
    angle = headingOf(dx, dy);
  }
  return angle;
}

/**
 * Moves you: a dodge and a dash keep their direction and speed, otherwise you walk where the input
 * points. Only walking gets slower by a status.
 */
export function moveHero(w: World, input: number): void {
  const { h } = w;
  const dodging = h[H.dodgeT]! > 0;
  const fixed = dodging || h[H.dashT]! > 0;
  if (!fixed && !isMoving(input)) return;
  const walk = idiv(walkSpeed(w.hero.stats.speed) * (100 - h[H.slowPct]!), 100);
  const speed = dodging ? DODGE_SPEED : fixed ? DASH_SPEED : walk;
  const angle = fixed ? h[H.moveH]! : angleOf(input);
  const dx = along(speed, cos256(angle));
  const dy = along(speed, sin256(angle));
  moveCircle(w.room, h, H.x, h, H.y, dx, dy, HERO_RADIUS);
}
