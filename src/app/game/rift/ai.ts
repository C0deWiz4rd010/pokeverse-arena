/**
 * What the foes do in a tick: think, announce an attack, carry it out, move. The attacks themselves
 * are areas and shots like all others, so nothing in here can hurt you.
 *
 * Fairness has three rules (`docs/rift-contract.md`, section 5): a foe only starts an attack where
 * you can see it on every screen, only a few prepare one at the same time, and every one is
 * announced for at least 30 ticks.
 *
 * In a room without waves nobody attacks: it is a stage for tests, demos and measurements that put
 * their foes there by hand. A boss in its own room has a mind of its own, see `bosses.ts`.
 */
import { startFoeArea } from './areas';
import { runBoss } from './bosses';
import { AREA_SHAPE, ELITE, FOE_STATE, isBoss } from './codes';
import { FOE_RADIUS, moveCircle } from './collide';
import { PUSH_SPEED, hitWall } from './effects';
import { EV, emit } from './events';
import { TILE, along, cos256, headingOf, idiv, sin256 } from './fixed';
import { ARCHETYPE_OF, FAR, NEAR, SPEED, SWIFT_PCT, attackType, type Archetype } from './foes';
import { forward } from './geometry';
import { GIFT, HOLDS } from './gifts';
import { fillGrid } from './grid';
import { FOE_CAP, H, KIND, type World } from './layout';
import { callFoes } from './rifts';
import { moreAttackers, pauseAt } from './risk';
import { aimFoeShot, fireFoeShot, freeShots } from './shots';
import { foePace, isStopped, wanderHeading } from './status';
import { sees, seesYou, steer } from './steer';
import { isWindingUp } from './warnings';

/** Everybody thinks every fourth tick, a quarter of them in each. */
const THINK_MASK = 3;

/** Half the box around you in which attacks may start: visible at 320 px and in landscape. */
export const FAIR_X = 4.75 * TILE;
export const FAIR_Y = 4.25 * TILE;
/** So many may announce an attack at once, by zone, and one swarmer more; `risk.ts` adds to it. */
export const ATTACKERS = [2, 3, 4] as const;

/* Sizes of the attacks; angles in 1/256 turn. */
export const BITE_RADIUS = 819;
/** From here a bite surely reaches you, if you stay. */
const BITE_REACH = TILE;
const CHARGE_LENGTH = 5 * TILE;
const CHARGE_HALF = TILE / 2;
const CHARGE_REACH = 4.5 * TILE;
const CHARGE_SPEED = 256;
const THROW_RADIUS = 1.5 * TILE;
const SWING_RADIUS = 2.5 * TILE;
const SWING_HALF = 32;
const SWING_REACH = 2.25 * TILE;
export const FOE_SHOT_SPEED = 85;

/* ----------------------------------------------------------------- the tick */

/** Who announces an attack right now; {@link countAttackers} fills them. */
let attackers = 0;
let swarmers = 0;

/** Part of a tick: the timers of the attacks. */
export function runAttackTimers(w: World): void {
  const { t, cd } = w.foe;
  const holds = w.gift[HOLDS]! > 0;
  for (let i = 0; i < FOE_CAP; i++) {
    if (t[i]! > 0) t[i] = t[i]! - 1;
    if (cd[i]! > 0 && !(holds && isHeldUp(w, i))) cd[i] = cd[i]! - 1;
  }
}

/**
 * With a boon that slows, pushes, chills or stuns, foes do not only walk less: their pause between
 * two attacks stands still while they are pushed or stopped, and is longer by as much as they are
 * slower. Most foes strike from where they stand, so without this those boons would be worth nothing.
 * A boss only walks less.
 */
function isHeldUp(w: World, i: number): boolean {
  const { h, foe } = w;
  if (isBoss(foe.kind[i]!)) return false;
  if (foe.pushT[i]! > 0 || isStopped(w, i)) return true;
  return ((h[H.tick]! + i) % 10) * 10 < foe.slowPct[i]!;
}

/** Part of a tick: every foe decides what it does. Nobody moves yet. */
export function runFoes(w: World): void {
  const { h, foe } = w;
  if (h[H.alive] === 0) return;
  const tick = h[H.tick]!;
  countAttackers(foe);
  fillGrid(w.room, foe);
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    if (h[H.aliveMax]! > 0 && isBoss(foe.kind[i]!)) {
      runBoss(w, i);
      continue;
    }
    if (foe.state[i]! >= FOE_STATE.warning && isBusy(w, i)) continue;
    if (((tick + i) & THINK_MASK) === 0 && !isStopped(w, i)) think(w, i);
  }
}

function countAttackers({ kind, state }: World['foe']): void {
  attackers = swarmers = 0;
  for (let i = 0; i < FOE_CAP; i++) {
    if (kind[i] === 0 || state[i] !== FOE_STATE.warning) continue;
    attackers++;
    if (kind[i] === KIND.swarmer) swarmers++;
  }
}

function think(w: World, i: number): void {
  const { h, foe } = w;
  if (foe.confuseT[i]! > 0) {
    foe.heading[i] = wanderHeading(w, i);
    foe.state[i] = FOE_STATE.walking;
    return;
  }
  const dx = h[H.x]! - foe.x[i]!;
  const dy = h[H.y]! - foe.y[i]!;
  const mind = ARCHETYPE_OF[foe.kind[i]!];
  if (mind && foe.cd[i] === 0 && mayAttack(w, i, dx, dy) && attack(w, i, mind, dx, dy)) return;
  steer(w, i, dx, dy, NEAR[foe.kind[i]!]!, FAR[foe.kind[i]!]!);
}

/* ------------------------------------------------------------------ attacks */

function mayAttack({ h, foe, room }: World, i: number, dx: number, dy: number): boolean {
  // Nobody comes into this room, so it is a stage.
  if (h[H.aliveMax] === 0) return false;
  if (Math.abs(dx) > FAIR_X || Math.abs(dy) > FAIR_Y) return false;
  // One swarmer does not count.
  const taken = attackers - Math.min(1, swarmers);
  const most = ATTACKERS[room.zone] + moreAttackers(room.risk);
  return taken < most || (swarmers === 0 && foe.kind[i] === KIND.swarmer);
}

/** Announces the attack of foe `i`, if you are where it can reach you. Says whether it did. */
function attack(w: World, i: number, mind: Archetype, dx: number, dy: number): boolean {
  const { foe } = w;
  const fast = foe.elite[i] === ELITE.swift ? SWIFT_PCT : 100;
  const warning = idiv(mind.warning * fast, 100);
  const at = announce(w, i, foe.kind[i]!, dx, dy, warning, mind.power);
  if (at < 0) return false;
  // As long as the picture says, with the options of the player.
  foe.t[i] = w.area.windupMax[at]!;
  // From now on, so that whoever breaks it off has won the whole pause.
  foe.cd[i] = foe.t[i] + pauseAt(mind.pause, w.room.risk);
  foe.state[i] = FOE_STATE.warning;
  foe.heading[i] = headingOf(dx, dy);
  attackers++;
  if (foe.kind[i] === KIND.swarmer) swarmers++;
  emit(w, EV.warn, i, foe.kind[i]!);
  return true;
}

/** Puts the warning into the room and returns its area, or -1 if there is no use or no place. */
function announce(
  w: World,
  i: number,
  kind: number,
  dx: number,
  dy: number,
  warning: number,
  power: number,
): number {
  const { h, foe, room } = w;
  const x = foe.x[i]!;
  const y = foe.y[i]!;
  const type = attackType(foe.species[i]!);
  const heading = headingOf(dx, dy);
  const square = dx * dx + dy * dy;
  const { circle, lane, cone } = AREA_SHAPE;
  switch (kind) {
    case KIND.swarmer:
      if (square > BITE_REACH * BITE_REACH) return -1;
      return startFoeArea(w, i, circle, x, y, heading, BITE_RADIUS, 0, warning, power, type);
    case KIND.runner:
      if (square > CHARGE_REACH * CHARGE_REACH || !seesYou(w, i)) return -1;
      return startFoeArea(
        w,
        i,
        lane,
        x,
        y,
        heading,
        CHARGE_LENGTH,
        CHARGE_HALF,
        warning,
        power,
        type,
      );
    case KIND.shooter:
      if (!seesYou(w, i) || !freeShots(w, 1)) return -1;
      return aimFoeShot(w, i, heading, warning, type);
    case KIND.thrower:
      return startFoeArea(
        w,
        i,
        circle,
        h[H.x]!,
        h[H.y]!,
        heading,
        THROW_RADIUS,
        0,
        warning,
        power,
        type,
      );
    case KIND.guard:
      if (square > SWING_REACH * SWING_REACH || !sees(room, x, y, x + dx, y + dy, 0)) return -1;
      return startFoeArea(
        w,
        i,
        cone,
        x,
        y,
        heading,
        SWING_RADIUS,
        SWING_HALF,
        warning,
        power,
        type,
      );
    default:
      return callFoes(w, i, warning);
  }
}

/** Whether foe `i` still warns or charges. Carries out an attack whose warning is over. */
function isBusy(w: World, i: number): boolean {
  const { foe } = w;
  const warned = foe.state[i] === FOE_STATE.warning;
  if (foe.t[i]! > 0 && (!warned || isWindingUp(w, i))) return true;
  // The area hits at the end of this tick by itself. If it is gone, the attack was broken off.
  foe.state[i] = FOE_STATE.standing;
  if (!warned || !isWindingUp(w, i)) return false;
  if (foe.kind[i] === KIND.shooter) shoot(w, i);
  if (foe.kind[i] === KIND.runner) charge(w, i);
  return true;
}

/** The area with which foe `i` warns. */
function warningOf({ area }: World, i: number): number {
  let at = 0;
  while (area.source[at] !== i || area.windup[at] === 0 || area.shape[at] === 0) at++;
  return at;
}

/** Along the line it has shown, even if a wave has carried the shooter away from it. */
function shoot(w: World, i: number): void {
  const { area, foe, shot } = w;
  const line = warningOf(w, i);
  const { power } = ARCHETYPE_OF[KIND.shooter]!;
  const at = fireFoeShot(w, i, area.heading[line]!, FOE_SHOT_SPEED, power, area.type[line]!);
  if (at < 0) return;
  shot.x[at] = shot.px[at] = area.x[line]!;
  shot.y[at] = shot.py[at] = area.y[line]!;
  foe.state[i] = FOE_STATE.standing;
}

function charge(w: World, i: number): void {
  const { foe, area } = w;
  foe.t[i] = idiv(area.a[warningOf(w, i)]!, CHARGE_SPEED);
  foe.state[i] = FOE_STATE.charging;
}

/* ----------------------------------------------------------------- movement */

/** A push comes first: nobody walks against it. Then everybody at the pace their status allows. */
export function moveFoes(w: World): void {
  const { foe, room, gift } = w;
  const crashes = gift[GIFT['water-passive']]! > 0;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const pushed = foe.pushT[i]! > 0;
    if (pushed) foe.pushT[i] = foe.pushT[i]! - 1;
    const heading = pushed ? foe.pushH[i]! : foe.heading[i]!;
    const speed = pushed ? PUSH_SPEED : foePace(w, i, wishedSpeed(foe, i));
    if (speed === 0) continue;
    const dx = along(speed, cos256(heading));
    const dy = along(speed, sin256(heading));
    const x = foe.x[i]!;
    const y = foe.y[i]!;
    moveCircle(room, foe.x, i, foe.y, i, dx, dy, FOE_RADIUS[foe.kind[i]!]!);
    if (!pushed || !crashes) continue;
    // Whoever slides along a wall still gets on, whoever runs into it does not.
    if (forward(foe.x[i]! - x, foe.y[i]! - y, heading) * 2 < speed) hitWall(w, i);
  }
}

function wishedSpeed(foe: World['foe'], i: number): number {
  const state = foe.state[i]!;
  if (state === FOE_STATE.charging) return CHARGE_SPEED;
  return state === FOE_STATE.walking ? SPEED[foe.kind[i]!]! : 0;
}
