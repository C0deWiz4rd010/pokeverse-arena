/** The simulation of one room: create a world, give it one input per tick, read the result. */
import { SeededRng } from '../../core/utils/rng';
import { FOE_RADIUS, HERO_RADIUS, moveCircle, separateFoes } from './collide';
import { ROOM_MAX, TILE, along, cos256, headingOf, idiv, sin256 } from './fixed';
import { moveHero, runHeroTimers, steerHero } from './hero';
import { readInput } from './input';
import { FOE_CAP, H, WORLD_SIZE, worldOver, type World } from './layout';
import type { HeroSpec, Outcome, RoomSpec } from './types';

export * from './layout';
export { hashWorld } from './hash';

/** Values of the header column `outcome`. */
const OUTCOMES: readonly Outcome[] = ['running', 'cleared', 'down'];

/** The middle of a tile. */
export function tileCentre(tile: number): number {
  return tile * TILE + TILE / 2;
}

/** `seed` is the seed of the run; the luck of this fight is a stream of its own per room. */
export function createWorld(room: RoomSpec, hero: HeroSpec, seed: string): World {
  checkRoom(room);
  const rng = new SeededRng(`${seed}:fight:${room.room}`);
  const w = worldOver(new Int32Array(WORLD_SIZE), room, hero, rng);
  const { h } = w;
  h[H.maxHp] = idiv(hero.stats.hp * hero.mods.hpPct, 100);
  h[H.hp] = Math.min(hero.hp, h[H.maxHp]!);
  h[H.x] = h[H.px] = tileCentre(room.spawn[0]);
  h[H.y] = h[H.py] = tileCentre(room.spawn[1]);
  h[H.revived] = hero.revived ? 1 : 0;
  h[H.nextId] = 1;
  h[H.rngFight] = rng.snapshot | 0;
  return w;
}

/** Larger rooms would break the promise that squared distances fit 32 bits. */
function checkRoom({ w, h, solid, spawn }: RoomSpec): void {
  if (w > ROOM_MAX || h > ROOM_MAX || solid.length !== w * h) {
    throw new Error(`Rift room of ${w} x ${h} tiles with ${solid.length} entries`);
  }
  if (solid[spawn[1] * w + spawn[0]] !== 0) throw new Error('Rift room starts inside a wall');
}

/**
 * Exactly one tick, and the only function that changes a running world. The order is a rule: it
 * decides who hits whom first, so a later step fills its place and moves nothing.
 */
export function stepWorld(w: World, input: number): void {
  const { h } = w;
  h[H.tick] = h[H.tick]! + 1;
  w.evN = 0;
  rememberPlaces(w);

  readInput(h, input);

  // Timers. D-3b, D-4: attacks, statuses and foes.
  runHeroTimers(h);

  // Hero. D-3b: attacks.
  steerHero(w, input);

  // Foe AI. D-4 replaces this stand-in.
  chaseHero(w);

  // Movement and walls. D-3b: dash and push.
  moveHero(w, input);
  moveFoes(w);

  separateFoes(w);

  // Shots: D-3b.
  // Areas: D-3b.
  // Status: D-3b.
  // Waves: D-4.
  // Outcome: D-3b (down), D-4 (cleared).

  h[H.rngFight] = w.rng.snapshot | 0;
}

/** The picture is drawn between the last place and this one. */
function rememberPlaces({ h, foe }: World): void {
  h[H.px] = h[H.x]!;
  h[H.py] = h[H.y]!;
  foe.px.set(foe.x);
  foe.py.set(foe.y);
}

/** Stand-in until D-4: every foe walks towards you at the same pace and stops when it touches you. */
const CHASE_SPEED = 40;
const STANDING = 0;
const WALKING = 1;

function chaseHero({ h, foe }: World): void {
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const dx = h[H.x]! - foe.x[i]!;
    const dy = h[H.y]! - foe.y[i]!;
    const touch = HERO_RADIUS + FOE_RADIUS[foe.kind[i]!]!;
    foe.heading[i] = headingOf(dx, dy);
    foe.state[i] = dx * dx + dy * dy > touch * touch ? WALKING : STANDING;
  }
}

function moveFoes({ foe, room }: World): void {
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0 || foe.state[i] !== WALKING) continue;
    const heading = foe.heading[i]!;
    const dx = along(CHASE_SPEED, cos256(heading));
    const dy = along(CHASE_SPEED, sin256(heading));
    moveCircle(room, foe.x, i, foe.y, i, dx, dy, FOE_RADIUS[foe.kind[i]!]!);
  }
}

/** An independent copy: both go on alike when they get the same input. */
export function cloneWorld(w: World): World {
  const copy = worldOver(w.m.slice(), w.room, w.hero, SeededRng.restore(w.rng.snapshot));
  copy.ev.set(w.ev);
  copy.evN = w.evN;
  return copy;
}

export function outcome(w: World): Outcome {
  return OUTCOMES[w.h[H.outcome]!]!;
}
