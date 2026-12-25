/**
 * Where the attacks of the boons go. They are areas like yours (`boon-moves.ts` has their numbers),
 * and with a full pool they are left out (`placeAttack`).
 *
 * They never set off what belongs to your own attacks. What happens when a foe falls hangs on its
 * state and not on who felled it: with four boons of a family most foes fall to one of its attacks.
 * Only a shatter does not make the next one, so that Fire alone runs through a crowd. That ends too,
 * for every foe bursts at most once.
 */
import { BLOW_TICKS, PATCH_EVERY, PATCH_RADIUS, placeAttack, scaled } from './area-pool';
import { SOURCE } from './boon-moves';
import { AREA_SHAPE, typeCode } from './codes';
import { TILE } from './fixed';
import { clearLength } from './geometry';
import { GIFT } from './gifts';
import { DODGE_SPEED, DODGE_TICKS } from './hero-pace';
import { H, type World } from './layout';

/** Half of 0.8 tiles, as wide as you, and a pulse every half second. */
const TRAIL_HALF = 410;
const TRAIL_TICKS = 120;
const TRAIL_EVERY = 30;
/** Shorter than your own patches, because it comes with every other dodge or so. */
const SEED_TICKS = 120;
/** Foes stand close when you roll away, so the hole is small. */
const RING_RADIUS = 3 * TILE;
const RING_HOLE = TILE;
const WAVE_LENGTH = 5 * TILE;
const WAVE_HALF = TILE;
/** Small, because whom it hits burns and bursts as well: a crowd would go off all at once. */
const BURST_RADIUS = 0.75 * TILE;
const SHATTER_RADIUS = 1.5 * TILE;
const BOLT_RADIUS = 0.75 * TILE;

/** What a dodge leaves behind. `h.x`, `h.y` are where it starts. */
export function leaveTraces(w: World, heading: number): void {
  const { h, gift } = w;
  const x = h[H.x]!;
  const y = h[H.y]!;
  if (gift[GIFT['fire-dodge']]! > 0) {
    streak(w, SOURCE.fireTrail, heading, DODGE_TICKS * DODGE_SPEED, TRAIL_HALF, TRAIL_TICKS);
  }
  if (gift[GIFT['ice-dodge']]! > 0) {
    const r = scaled(w, SOURCE.iceRing, RING_RADIUS);
    placeAttack(w, SOURCE.iceRing, AREA_SHAPE.ring, x, y, 0, r, RING_HOLE, BLOW_TICKS, 0);
  }
  if (gift[GIFT['water-dodge']]! > 0) sendWave(w, SOURCE.backWave, heading + 128);
  if (gift[GIFT['grass-dodge']]! > 0) circle(w, SOURCE.seedPatch, x, y, PATCH_RADIUS, SEED_TICKS);
}

/** A wave from where you stand. */
export function sendWave(w: World, source: number, heading: number): void {
  streak(w, source, heading, WAVE_LENGTH, WAVE_HALF, BLOW_TICKS);
}

/** A bolt on foe `i`. */
export function strikeBolt(w: World, i: number): void {
  circle(w, SOURCE.bolt, w.foe.x[i]!, w.foe.y[i]!, BOLT_RADIUS, BLOW_TICKS);
}

/** Foe `i` has just fallen to attack `source`; its row can still be read. */
export function leaveRemains(w: World, i: number, source: number): void {
  const { foe, gift } = w;
  const x = foe.x[i]!;
  const y = foe.y[i]!;
  if (gift[GIFT.fire4]! > 0 && foe.burnT[i]! > 0) {
    circle(w, SOURCE.burst, x, y, BURST_RADIUS, BLOW_TICKS);
  }
  if (gift[GIFT.ice4]! > 0 && foe.freezeT[i]! > 0 && source !== SOURCE.shatter) {
    circle(w, SOURCE.shatter, x, y, SHATTER_RADIUS, BLOW_TICKS);
  }
}

/** Whatever stays longer than a blow hits again and again. */
function circle(w: World, source: number, x: number, y: number, r: number, ticks: number): void {
  const every = ticks > BLOW_TICKS ? PATCH_EVERY : 0;
  placeAttack(w, source, AREA_SHAPE.circle, x, y, 0, scaled(w, source, r), 0, ticks, every);
}

/** A lane from where you stand, up to the first wall. */
function streak(
  w: World,
  source: number,
  heading: number,
  length: number,
  half: number,
  ticks: number,
): void {
  const { h, room, attacks } = w;
  const x = h[H.x]!;
  const y = h[H.y]!;
  const a = clearLength(room, x, y, heading, length, typeCode(attacks[source]!.type));
  const every = ticks > BLOW_TICKS ? TRAIL_EVERY : 0;
  const b = scaled(w, source, half);
  placeAttack(w, source, AREA_SHAPE.lane, x, y, heading, a, b, ticks, every);
}
