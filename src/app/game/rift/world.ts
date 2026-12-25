/** The simulation of one room: create a world, give it one input per tick, read the result. */
import { SeededRng } from '../../core/utils/rng';
import { runAreas } from './areas';
import { runAttacks } from './attack';
import { FOE_RADIUS, HERO_RADIUS, moveCircle, separateFoes } from './collide';
import { PUSH_SPEED } from './effects';
import { EV, YOU, emit } from './events';
import { ROOM_MAX, TILE, along, cos256, headingOf, idiv, sin256 } from './fixed';
import { moveHero, runHeroTimers, steerHero } from './hero';
import { readInput } from './input';
import { FOE_CAP, H, WORLD_SIZE, worldOver, type World } from './layout';
import { runShots } from './shots';
import {
  endHeroStatuses,
  foePace,
  isStopped,
  runFoeTimers,
  runLosses,
  wanderHeading,
} from './status';
import type { HeroSpec, Outcome, RoomSpec } from './types';

export * from './layout';
export { hashWorld } from './hash';

/** Values of the header column `outcome`. */
const OUTCOMES: readonly Outcome[] = ['running', 'cleared', 'down'];
const RUNNING = 0;
const DOWN = 2;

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
 * decides who hits whom first, so a later step fills its place and moves nothing. A room that is
 * over stands still.
 */
export function stepWorld(w: World, input: number): void {
  const { h } = w;
  w.evN = 0;
  rememberPlaces(w);
  if (h[H.outcome] !== RUNNING) return;
  h[H.tick] = h[H.tick]! + 1;

  readInput(h, input);

  // Timers. D-4: `t` and `cd` of the foes.
  runHeroTimers(h);
  endHeroStatuses(h);
  runFoeTimers(w);

  // Hero.
  steerHero(w, input);
  runAttacks(w, input);

  // Foe AI. D-4 replaces this stand-in.
  chaseHero(w);

  // Movement and walls.
  moveHero(w, input);
  moveFoes(w);

  separateFoes(w);

  runShots(w);
  runAreas(w);
  runLosses(w);

  // Waves: D-4.

  // Outcome. D-4: cleared, which counts less than being down.
  if (h[H.hp] === 0) {
    h[H.outcome] = DOWN;
    emit(w, EV.down, YOU, 0);
  }

  h[H.rngFight] = w.rng.snapshot | 0;
}

/** The picture is drawn between the last place and this one. */
function rememberPlaces({ h, foe, shot }: World): void {
  h[H.px] = h[H.x]!;
  h[H.py] = h[H.y]!;
  foe.px.set(foe.x);
  foe.py.set(foe.y);
  shot.px.set(shot.x);
  shot.py.set(shot.y);
}

/** Stand-in until D-4: every foe walks towards you at the same pace and stops when it touches you. */
const CHASE_SPEED = 40;
const STANDING = 0;
const WALKING = 1;

function chaseHero(w: World): void {
  const { h, foe } = w;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0 || isStopped(w, i)) continue;
    if (foe.confuseT[i]! > 0) {
      foe.heading[i] = wanderHeading(w, i);
      foe.state[i] = WALKING;
      continue;
    }
    const dx = h[H.x]! - foe.x[i]!;
    const dy = h[H.y]! - foe.y[i]!;
    const touch = HERO_RADIUS + FOE_RADIUS[foe.kind[i]!]!;
    foe.heading[i] = headingOf(dx, dy);
    foe.state[i] = dx * dx + dy * dy > touch * touch ? WALKING : STANDING;
  }
}

/** A push comes first: nobody walks against it. Then everybody at the pace their status allows. */
function moveFoes(w: World): void {
  const { foe, room } = w;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const pushed = foe.pushT[i]! > 0;
    if (pushed) foe.pushT[i] = foe.pushT[i]! - 1;
    else if (foe.state[i] !== WALKING) continue;
    const heading = pushed ? foe.pushH[i]! : foe.heading[i]!;
    const speed = pushed ? PUSH_SPEED : foePace(w, i, CHASE_SPEED);
    if (speed === 0) continue;
    const dx = along(speed, cos256(heading));
    const dy = along(speed, sin256(heading));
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
