/** The simulation of one room: create a world, give it one input per tick, read the result. */
import { moveFoes, runAttackTimers, runFoes } from './ai';
import { runAreas } from './areas';
import { runAttacks } from './attack';
import { separateFoes } from './collide';
import { EV, YOU, emit } from './events';
import { ROOM_MAX, TILE, idiv } from './fixed';
import { runGifts, saveHero } from './gift-ticks';
import { moveHero, runHeroTimers, steerHero } from './hero';
import { readInput } from './input';
import { H, WORLD_SIZE, worldOver, type World } from './layout';
import { FightLuck } from './luck';
import { runShots } from './shots';
import { endHeroStatuses, runFoeTimers, runLosses } from './status';
import type { HeroSpec, Outcome, RoomSpec } from './types';
import { aliveLimit, runWaves } from './waves';

export * from './layout';
export { hashWorld } from './hash';

/** Values of the header column `outcome`. */
const OUTCOMES: readonly Outcome[] = ['running', 'cleared', 'down'];
const RUNNING = 0;
const CLEARED = 1;
const DOWN = 2;

/** The middle of a tile. */
export function tileCentre(tile: number): number {
  return tile * TILE + TILE / 2;
}

/** `seed` is the seed of the run; the luck of this fight is a stream of its own per room. */
export function createWorld(room: RoomSpec, hero: HeroSpec, seed: string): World {
  checkRoom(room);
  const rng = new FightLuck(`${seed}:fight:${room.room}`);
  const w = worldOver(new Int32Array(WORLD_SIZE), room, hero, rng);
  const { h } = w;
  h[H.maxHp] = idiv(hero.stats.hp * hero.mods.hpPct, 100);
  h[H.hp] = Math.min(hero.hp, h[H.maxHp]!);
  h[H.x] = h[H.px] = tileCentre(room.spawn[0]);
  h[H.y] = h[H.py] = tileCentre(room.spawn[1]);
  h[H.revived] = hero.revived ? 1 : 0;
  h[H.nextId] = 1;
  h[H.aliveMax] = aliveLimit(room);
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

  // Timers.
  runHeroTimers(h);
  endHeroStatuses(h);
  runFoeTimers(w);
  runAttackTimers(w);

  // Hero.
  steerHero(w, input);
  runAttacks(w, input);
  runGifts(w);

  runFoes(w);

  // Movement and walls.
  moveHero(w, input);
  moveFoes(w);

  separateFoes(w);

  runShots(w);
  runAreas(w);
  runLosses(w);

  const isThatAll = runWaves(w);

  if (h[H.hp] === 0) saveHero(w);

  // Whoever falls together with the last foe is down.
  if (h[H.hp] === 0) {
    h[H.outcome] = DOWN;
    emit(w, EV.down, YOU, 0);
  } else if (isThatAll) {
    h[H.outcome] = CLEARED;
    emit(w, EV.cleared, YOU, 0);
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

/** An independent copy: both go on alike when they get the same input. */
export function cloneWorld(w: World): World {
  const copy = worldOver(w.m.slice(), w.room, w.hero, FightLuck.restore(w.rng.snapshot));
  copy.ev.set(w.ev);
  copy.evN = w.evN;
  return copy;
}

export function outcome(w: World): Outcome {
  return OUTCOMES[w.h[H.outcome]!]!;
}
