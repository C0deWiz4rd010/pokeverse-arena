/**
 * Who comes when: a room has waves, a wave has a list of foes, and each of them steps out of a
 * rift. The next wave starts as soon as little is left of this one, or after a while. A room is
 * cleared when all waves are through and nobody is left, however the last one fell.
 *
 * `wave` = number of the wave that runs, from 1; `waveT` = its age; `spawnI` = how many of it have
 * got their rift; `pointsLeft` = points of all foes of the waves so far that are not defeated yet.
 * A room without waves is a stage: nobody comes, and it is never cleared. That of a boss has rules
 * of its own (`bosses.ts`).
 */
import { runBossRoom } from './bosses';
import { ELITE } from './codes';
import { EV, YOU, emit } from './events';
import { TILE } from './fixed';
import { ARCHETYPES } from './foes';
import { GIFT } from './gifts';
import { addShield, shieldMost } from './health';
import { H, KIND, type World } from './layout';
import {
  countRifts,
  freePlaces,
  isAwayFromYou,
  isRiftAt,
  openWaveRift,
  runRifts,
  splitFallen,
} from './rifts';
import type { RoomSpec, Wave } from './types';

/** So many foes may be there at once, by zone. Rooms full of swarmers have a limit of their own. */
export const ALIVE_MAX = [10, 14, 18] as const;
export const SWARM_MAX = 28;
/** The next wave starts when this percentage of the points of the current one is left … */
const REST_PCT = 20;
/** … or after so many ticks. */
export const WAVE_TICKS = 720;
/** Between two rifts of a wave. */
const RIFT_EVERY = 6;

/** A room of nothing but swarmers. Zone 1 has none, because it could not be told from a wave. */
export function isSwarmRoom({ zone, kind, waves }: RoomSpec): boolean {
  return (
    zone > 0 &&
    kind === 'fight' &&
    waves.length > 0 &&
    waves.every((wave) => wave.foes.every((foe) => foe.kind === 'swarmer'))
  );
}

/** How many foes a room lets in at once; 0 for a stage. A boss is alone. */
export function aliveLimit(room: RoomSpec): number {
  if (room.kind === 'boss') return 1;
  if (room.waves.length === 0) return 0;
  return isSwarmRoom(room) ? SWARM_MAX : ALIVE_MAX[room.zone];
}

function pointsOf(wave: Wave): number {
  let sum = 0;
  for (let i = 0; i < wave.foes.length; i++) sum += ARCHETYPES[wave.foes[i]!.kind].points;
  return sum;
}

/** Part of a tick: rifts, waves, and whether that was all. */
export function runWaves(w: World): boolean {
  const { h, room } = w;
  if (h[H.aliveMax] === 0) return false;
  if (room.kind === 'boss') return runBossRoom(w);
  if (room.kind === 'elite') splitFallen(w);
  runRifts(w);
  const count = room.waves.length;
  const size = h[H.wave] === 0 ? 0 : room.waves[h[H.wave]! - 1]!.foes.length;
  h[H.waveT] = h[H.waveT]! + 1;
  if (h[H.spawnI]! < size) {
    if (h[H.waveT]! % RIFT_EVERY === 0) openNext(w);
    return false;
  }
  if (h[H.wave]! < count) {
    if (isTimeForNext(h)) startWave(w);
    return false;
  }
  return h[H.alive] === 0 && countRifts(w) === 0;
}

function isTimeForNext(h: Int32Array): boolean {
  if (h[H.wave] === 0 || h[H.waveT]! >= WAVE_TICKS) return true;
  return h[H.pointsLeft]! * 100 <= h[H.wavePoints]! * REST_PCT;
}

function startWave(w: World): void {
  const { h, room } = w;
  const points = pointsOf(room.waves[h[H.wave]!]!);
  h[H.wave] = h[H.wave]! + 1;
  h[H.waveT] = h[H.spawnI] = 0;
  h[H.wavePoints] = points;
  h[H.pointsLeft] = h[H.pointsLeft]! + points;
  emit(w, EV.wave, YOU, h[H.wave]!);
  addShield(w, w.gift[GIFT.rock2]!, shieldMost(w));
}

/** Opens the rift for the next foe of the wave, if there is room for it and a place away from you. */
function openNext(w: World): void {
  const { h, room } = w;
  if (freePlaces(w) <= 0) return;
  const next = room.waves[h[H.wave]! - 1]!.foes[h[H.spawnI]!]!;
  const count = room.holes.length;
  for (let n = 0; n < count; n++) {
    const [column, row] = room.holes[(next.hole + n) % count]!;
    const x = column * TILE + TILE / 2;
    const y = row * TILE + TILE / 2;
    if (!isAwayFromYou(w, x, y) || isRiftAt(w, x, y)) continue;
    const elite = next.elite ? ELITE[next.elite] : 0;
    const { points } = ARCHETYPES[next.kind];
    const at = openWaveRift(w, KIND[next.kind], next.species, x, y, elite, points);
    if (at >= 0) h[H.spawnI] = h[H.spawnI]! + 1;
    return;
  }
}
