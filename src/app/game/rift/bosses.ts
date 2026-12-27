/**
 * The three bosses: how one comes into its room, what it does in every tick, how its second phase
 * begins, and when the room is over. What they are is data in `data/kits.ts`, their attacks are in
 * `boss-patterns.ts`. A boss uses no luck: the same steps give the same fight.
 *
 * Columns: `phase` 1 or 2 (0 = it has not begun yet), `step` = place in its order, `pattern` = what
 * it announces, 0 = nothing. While it warns or leaps, `t` = ticks to the second part or to the hit.
 * Otherwise `cd` = the opening for you and then its walk: above the length of the walk it stands, at
 * 0 it attacks; `t` lasts {@link PATIENCE} ticks longer. In the header `wave` is 1 once its rift is
 * open, and `waveT` counts from there.
 */
import { PATTERNS, isLeap, layPattern, reaches, type BossPattern } from './boss-patterns';
import { AREA_SHAPE, FOE_STATE, OWNER } from './codes';
import { BOSSES, type BossDef, type BossStep } from './data/kits';
import { EV, emit } from './events';
import { TILE, idiv } from './fixed';
import { FAR } from './foes';
import { GIFT } from './gifts';
import { addShield, shieldMost } from './health';
import { AREA_CAP, FOE_CAP, H, KIND, SHOT_CAP, type World } from './layout';
import { countRifts, openRift, runRifts } from './rifts';
import { bossesBeginAngry } from './risk';
import { steer } from './steer';

/** Ticks its rift can be seen. */
export const ARRIVAL = 60;
/** After it has stepped out: so long until its first attack. */
export const LOOK = 60;
/** It stands still for so long after its last hit, and when its second phase begins. */
export const OPENING = 60;
/** If the next pattern does not reach you for so long, it goes on with the one after it. */
export const PATIENCE = 60;
/** It is in the air in the last ticks of a slam. */
export const LEAP = 24;
/** It thinks about its way every fourth tick, like everybody. */
const THINK_MASK = 3;

interface Step {
  readonly first: BossPattern;
  readonly then: BossPattern | null;
  /** 0 = when the first hits. */
  readonly after: number;
}
interface Plan {
  readonly walk: readonly number[];
  readonly order: readonly (readonly Step[])[];
  /** Instead of both, for a boss that begins with phase 2. */
  readonly fromStart: readonly Step[];
}

const stepsOf = (steps: readonly BossStep[]): readonly Step[] =>
  steps.map(({ first, then, after }) => ({
    first: PATTERNS[first],
    then: then ? PATTERNS[then] : null,
    after: after ?? 0,
  }));

const planOf = ({ walk, order, fromStart }: BossDef): Plan => ({
  walk,
  order: order.map(stepsOf),
  fromStart: stepsOf(fromStart ?? order[1]),
});

/** By the foe column `kind`, from the first boss on. */
const PLANS: readonly Plan[] = [...BOSSES].sort((a, b) => KIND[a.slug] - KIND[b.slug]).map(planOf);

/** Place of the boss in the pool of foes, or -1 while there is none. */
export function bossOf({ foe }: World): number {
  for (let i = 0; i < FOE_CAP; i++) if (foe.kind[i]! >= KIND.snorlax) return i;
  return -1;
}

/* ---------------------------------------------------------------- the fight */

function planFor({ foe }: World, i: number): Plan {
  return PLANS[foe.kind[i]! - KIND.snorlax]!;
}

function walkOf(w: World, i: number): number {
  return planFor(w, i).walk[w.foe.phase[i]! - 1]!;
}

/** What it does over and over now. */
function orderOf(w: World, i: number): readonly Step[] {
  const { order, fromStart } = planFor(w, i);
  return bossesBeginAngry(w.room.risk) ? fromStart : order[w.foe.phase[i]! - 1]!;
}

function stepOf(w: World, i: number): Step {
  return orderOf(w, i)[w.foe.step[i]!]!;
}

function nextStep(w: World, i: number): void {
  const { step } = w.foe;
  const count = orderOf(w, i).length;
  step[i] = (step[i]! + 1) % count;
}

/** Nothing is announced any more. It has `ticks` until its next attack. */
function rest({ foe }: World, i: number, ticks: number): void {
  foe.state[i] = FOE_STATE.standing;
  foe.pattern[i] = 0;
  foe.cd[i] = ticks;
  foe.t[i] = ticks + PATIENCE;
}

/** Part of a tick, in place of the thoughts of other foes: what boss `i` does. */
export function runBoss(w: World, i: number): void {
  const { h, foe } = w;
  if (foe.phase[i] === 0) return;
  if (foe.state[i]! >= FOE_STATE.warning) return carryOut(w, i);
  if (foe.cd[i]! > walkOf(w, i)) {
    foe.state[i] = FOE_STATE.standing;
    return;
  }
  if (foe.cd[i] === 0 && attack(w, i)) return;
  if (((h[H.tick]! + i) & THINK_MASK) !== 0) return;
  steer(w, i, h[H.x]! - foe.x[i]!, h[H.y]! - foe.y[i]!, 0, FAR[foe.kind[i]!]!);
}

/** Announces the next pattern if you are where it reaches you. Says whether it did. */
function attack(w: World, i: number): boolean {
  const { foe } = w;
  const { first, then, after } = stepOf(w, i);
  const warning = reaches(w, i, first) ? layPattern(w, i, first) : 0;
  if (warning > 0) {
    foe.t[i] = then && after > 0 ? after : warning;
    foe.state[i] = FOE_STATE.warning;
    return true;
  }
  if (foe.t[i] === 0) {
    nextStep(w, i);
    foe.t[i] = PATIENCE;
  }
  return false;
}

/** It has announced something: leaps, adds the second part, or has done it. */
function carryOut(w: World, i: number): void {
  const { foe } = w;
  leap(w, i);
  if (foe.t[i]! > 0) return;
  const { first, then } = stepOf(w, i);
  if (then && foe.pattern[i] === first.id) {
    foe.t[i] = layPattern(w, i, then);
    if (foe.t[i] > 0) {
      foe.state[i] = FOE_STATE.warning;
      return;
    }
    // No place for the second part: the first is all there is, and it rests when that has hit.
    foe.pattern[i] = 0;
    foe.t[i] = ticksToHit(w, i);
    if (foe.t[i] > 0) return;
  }
  // The areas hit at the end of this tick by themselves.
  nextStep(w, i);
  rest(w, i, OPENING + walkOf(w, i));
}

/** Ticks until the last area of boss `i` hits; 0 = in this tick or never. */
function ticksToHit({ area }: World, i: number): number {
  let longest = 1;
  for (let n = 0; n < AREA_CAP; n++) {
    if (area.shape[n] === 0 || area.owner[n] !== OWNER.foe || area.source[n] !== i) continue;
    longest = Math.max(longest, area.windup[n]!);
  }
  return longest - 1;
}

/** The last ticks of a slam: straight through the air to the middle of its circle. */
function leap({ foe, area }: World, i: number): void {
  const left = foe.t[i]!;
  if (left >= LEAP || !isLeap(foe.pattern[i]!)) return;
  for (let n = 0; n < AREA_CAP; n++) {
    if (area.shape[n] !== AREA_SHAPE.circle || area.owner[n] !== OWNER.foe) continue;
    // One that has hit can still be seen.
    if (area.source[n] !== i || area.windup[n] === 0) continue;
    foe.state[i] = FOE_STATE.leaping;
    foe.x[i] = foe.x[i]! + idiv(area.x[n]! - foe.x[i]!, left + 1);
    foe.y[i] = foe.y[i]! + idiv(area.y[n]! - foe.y[i]!, left + 1);
    return;
  }
}

/* ----------------------------------------------------------------- the room */

/** Part of a tick, in place of the waves. Says whether the boss has fallen. */
export function runBossRoom(w: World): boolean {
  const { h, foe } = w;
  if (h[H.wave] === 0) {
    openDoor(w);
    return false;
  }
  h[H.waveT] = h[H.waveT]! + 1;
  runRifts(w);
  const i = bossOf(w);
  if (i < 0) return countRifts(w) === 0;
  if (foe.phase[i] === 0) begin(w, i);
  else if (foe.phase[i] === 1 && foe.hp[i]! * 2 <= foe.maxHp[i]!) {
    // Whoever is in the air comes down first.
    if (foe.state[i] !== FOE_STATE.leaping) change(w, i);
  }
  return false;
}

/** Its rift opens opposite to where you start; the next tick tries again if there is no place. */
function openDoor(w: World): void {
  const { h, room } = w;
  const { slug, species } = BOSSES.find((boss) => boss.slug === room.boss)!;
  const x = (room.w - 1 - room.spawn[0]) * TILE + TILE / 2;
  const y = (room.h - 1 - room.spawn[1]) * TILE + TILE / 2;
  if (openRift(w, -1, KIND[slug], species, x, y, ARRIVAL, 0, 0) >= 0) h[H.wave] = 1;
}

/** At the highest risk it comes as others are after half their HP. */
function begin(w: World, i: number): void {
  w.foe.phase[i] = bossesBeginAngry(w.room.risk) ? 2 : 1;
  rest(w, i, LOOK);
  emit(w, EV.phase, i, 1);
  // A boss room has no waves, so what every wave gives comes here once.
  addShield(w, w.gift[GIFT.rock2]!, shieldMost(w));
}

/** Half its HP is gone: everything it has announced goes, and you get an opening. */
function change(w: World, i: number): void {
  const { foe, area, shot } = w;
  for (let n = 0; n < AREA_CAP; n++) if (area.owner[n] === OWNER.foe) area.shape[n] = 0;
  for (let n = 0; n < SHOT_CAP; n++) if (shot.owner[n] === OWNER.foe) shot.kind[n] = 0;
  foe.phase[i] = 2;
  foe.step[i] = 0;
  rest(w, i, OPENING + walkOf(w, i));
  emit(w, EV.phase, i, 2);
}
