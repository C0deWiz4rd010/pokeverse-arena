/**
 * Status problems of foes and yours. They are refreshed, never added up. A foe that was stopped
 * cannot be stopped again for a while, bosses never, and you never lose control.
 */
import { isBoss, typeOfCode } from './codes';
import { foeSheet, isImmune } from './damage';
import { EV, STATUS, YOU, emit } from './events';
import { idiv } from './fixed';
import { GIFT } from './gifts';
import { loseFoeHp, loseHeroHp } from './health';
import { FOE_CAP, H, type World } from './layout';
import type { AilmentId } from './types';
import { interrupt } from './warnings';

/* All times in ticks. */
const BURN_TICKS = 180;
const POISON_TICKS = 360;
const PARALYSIS_TICKS = 180;
const FREEZE_TICKS = 60;
const SLEEP_TICKS = 120;
const CONFUSION_TICKS = 60;
const CHILL_TICKS = 180;
export const SLOW_TICKS = 60;
const CRACK_TICKS = 180;
const WEAK_TICKS = 120;
const HERO_FREEZE_TICKS = 90;
/** After a full stop. */
export const IMMUNE_TICKS = 240;

/** Percent. */
export const SLOW_PCT = 30;
const PARALYSIS_PCT = 50;
const BOSS_SLOW_MAX = 30;
const HERO_PARALYSIS_PCT = 30;
const HERO_FREEZE_PCT = 40;
/** So many chills in a row freeze. */
const CHILLS = 3;

/** A loss every so many ticks: this part of the maximum HP, at least 1. */
const LOSS_EVERY = 30;
const LOSS_PART = 96;
const TOXIC_PART = 64;
/** Bosses lose an eighth. With a quarter one burn alone took a fourth of the fight away. */
const BOSS_PART = 8;

/**
 * Most problems begin after everybody has moved, and the timers of the next tick take one off
 * before anybody moves again. So one more is needed for `ticks` full ticks.
 */
export function lasting(ticks: number): number {
  return ticks + 1;
}

/* ------------------------------------------------------------------ foes */

/** Sets a timer to a full length; says so only when it was not running. */
function start(w: World, timer: Int32Array, i: number, ticks: number, status: number): void {
  if (timer[i] === 0) emit(w, EV.status, i, status);
  timer[i] = Math.max(timer[i]!, ticks);
}

export function burnFoe(w: World, i: number): void {
  if (foeSheet(w.foe.species[i]!).noBurn) return;
  start(w, w.foe.burnT, i, BURN_TICKS * Math.max(1, w.gift[GIFT.fire2]!), STATUS.burn);
}

/** Toxic is stronger than poison and stays until both are over. */
export function poisonFoe(w: World, i: number, toxic: boolean): void {
  const { foe } = w;
  if (foeSheet(foe.species[i]!).noPoison) return;
  if (toxic && foe.toxic[i] === 0) {
    foe.toxic[i] = 1;
    foe.poisonT[i] = POISON_TICKS;
    emit(w, EV.status, i, STATUS.toxic);
    return;
  }
  start(w, foe.poisonT, i, POISON_TICKS, STATUS.poison);
}

/** The stronger slow wins; an equal one starts its time anew. */
export function slowFoe(w: World, i: number, pct: number, ticks: number, status: number): void {
  const { foe } = w;
  const strength = isBoss(foe.kind[i]!) ? Math.min(pct, BOSS_SLOW_MAX) : pct;
  if (strength < foe.slowPct[i]!) return;
  if (strength > foe.slowPct[i]!) {
    foe.slowPct[i] = strength;
    foe.slowT[i] = 0;
  }
  start(w, foe.slowT, i, lasting(ticks), status);
}

/** Returns whether this species can get it. */
export function paralyseFoe(w: World, i: number): boolean {
  if (foeSheet(w.foe.species[i]!).noParalysis) return false;
  slowFoe(w, i, PARALYSIS_PCT, PARALYSIS_TICKS, STATUS.paralysis);
  return true;
}

/** `chills` at once: the third one within the time freezes. */
export function chillFoe(w: World, i: number, chills: number): void {
  const { foe } = w;
  if (foeSheet(foe.species[i]!).noFreeze) return;
  foe.chill[i] = Math.min(CHILLS, foe.chill[i]! + chills);
  foe.chillT[i] = lasting(CHILL_TICKS);
  const ticks = FREEZE_TICKS + w.gift[GIFT.ice2]!;
  if (foe.chill[i] === CHILLS && stopFoe(w, i, foe.freezeT, ticks, STATUS.freeze)) {
    foe.chill[i] = foe.chillT[i] = 0;
  }
}

function sleepFoe(w: World, i: number): void {
  stopFoe(w, i, w.foe.sleepT, SLEEP_TICKS, STATUS.sleep);
}

/** A stop without a type, for boons. */
export function stunFoe(w: World, i: number, ticks: number): void {
  stopFoe(w, i, w.foe.stunT, ticks, STATUS.stun);
}

/** Stops a foe and breaks off its attack. A boss is only slowed for as long. */
function stopFoe(w: World, i: number, timer: Int32Array, ticks: number, status: number): boolean {
  const { foe } = w;
  if (isBoss(foe.kind[i]!)) {
    slowFoe(w, i, BOSS_SLOW_MAX, ticks, STATUS.slow);
    return true;
  }
  if (foe.immuneT[i]! > 0) return false;
  timer[i] = lasting(ticks);
  foe.immuneT[i] = IMMUNE_TICKS;
  emit(w, EV.status, i, status);
  interrupt(w, i);
  return true;
}

export function isStopped({ foe }: World, i: number): boolean {
  return foe.freezeT[i]! > 0 || foe.stunT[i]! > 0 || foe.sleepT[i]! > 0;
}

/** Slowed, chilled or stopped: what the Ice boon hits harder. */
export function isHampered(w: World, i: number): boolean {
  return w.foe.slowT[i]! > 0 || w.foe.chillT[i]! > 0 || isStopped(w, i);
}

/** Bosses keep their head. */
export function confuseFoe(w: World, i: number): void {
  if (isBoss(w.foe.kind[i]!)) return;
  start(w, w.foe.confuseT, i, lasting(CONFUSION_TICKS), STATUS.confusion);
}

export function crackFoe(w: World, i: number): void {
  start(w, w.foe.crackT, i, lasting(CRACK_TICKS), STATUS.crack);
}

export function weakenFoe(w: World, i: number): void {
  start(w, w.foe.weakT, i, lasting(WEAK_TICKS), STATUS.weak);
}

/** The status problem of a move, as in the games. */
export function afflictFoe(w: World, i: number, ailment: AilmentId): void {
  switch (ailment) {
    case 'burn':
      return burnFoe(w, i);
    case 'poison':
    case 'toxic':
      return poisonFoe(w, i, ailment === 'toxic');
    case 'paralysis':
      paralyseFoe(w, i);
      return;
    case 'freeze':
      return chillFoe(w, i, CHILLS);
    case 'sleep':
      return sleepFoe(w, i);
    case 'confusion':
      return confuseFoe(w, i);
  }
}

/** Percent of its damage that a foe still deals: a burn takes 20, a Fairy attack 25. */
export function strengthOf({ foe }: World, i: number): number {
  const burnt = foe.burnT[i]! > 0 ? 80 : 100;
  return foe.weakT[i]! > 0 ? idiv(burnt * 3, 4) : burnt;
}

/** How far a foe gets in this tick when it wants to go `speed`. */
export function foePace(w: World, i: number, speed: number): number {
  return isStopped(w, i) ? 0 : idiv(speed * (100 - w.foe.slowPct[i]!), 100);
}

/** Where a confused foe goes: every half second somewhere else, everybody somewhere else. */
export function wanderHeading({ h, foe }: World, i: number): number {
  return (foe.id[i]! * 97 + (h[H.tick]! >> 5) * 71) & 255;
}

/* ------------------------------------------------------------------- you */

/** Sets one of your timers to a full length; says so only when it was not running. */
function startOnYou(w: World, timer: number, ticks: number, status: number): void {
  const { h } = w;
  if (h[timer] === 0) emit(w, EV.status, YOU, status);
  h[timer] = Math.max(h[timer]!, ticks);
}

function slowHero(w: World, pct: number, ticks: number, status: number): void {
  const { h } = w;
  if (pct < h[H.slowPct]!) return;
  if (pct > h[H.slowPct]!) {
    h[H.slowPct] = pct;
    h[H.slowT] = 0;
  }
  startOnYou(w, H.slowT, lasting(ticks), status);
}

export function chillHero(w: World): void {
  const { h, hero } = w;
  if (isImmune(hero, 'freeze')) return;
  h[H.chill] = h[H.chill]! + 1;
  h[H.chillT] = lasting(CHILL_TICKS);
  if (h[H.chill]! < CHILLS) return;
  h[H.chill] = h[H.chillT] = 0;
  slowHero(w, HERO_FREEZE_PCT, HERO_FREEZE_TICKS, STATUS.freeze);
}

/** Sleep and confusion would take control away from you, so they do nothing. */
export function afflictHero(w: World, ailment: AilmentId): void {
  const { h, hero } = w;
  if (ailment === 'sleep' || ailment === 'confusion') return;
  if (isImmune(hero, ailment)) return;
  if (ailment === 'burn') {
    startOnYou(w, H.burnT, BURN_TICKS, STATUS.burn);
  } else if (ailment === 'paralysis') {
    slowHero(w, HERO_PARALYSIS_PCT, PARALYSIS_TICKS, STATUS.paralysis);
  } else if (ailment === 'freeze') {
    slowHero(w, HERO_FREEZE_PCT, HERO_FREEZE_TICKS, STATUS.freeze);
  } else if (ailment === 'toxic' && h[H.toxic] === 0) {
    h[H.toxic] = 1;
    h[H.poisonT] = POISON_TICKS;
    emit(w, EV.status, YOU, STATUS.toxic);
  } else {
    startOnYou(w, H.poisonT, POISON_TICKS, STATUS.poison);
  }
}

/** What the type of a foe's attack leaves on you, so that you can learn it like your own attacks. */
export function typeOnHero(w: World, type: number): void {
  switch (typeOfCode(type)) {
    case 'fire':
      return afflictHero(w, 'burn');
    case 'poison':
      return afflictHero(w, 'poison');
    case 'electric':
      return afflictHero(w, 'paralysis');
    case 'ice':
      return chillHero(w);
    default:
  }
}

/* ------------------------------------------------------------------ ticks */

/** Your countdowns are in `hero.ts`; this clears what belongs to one that has ended. */
export function endHeroStatuses(h: Int32Array): void {
  if (h[H.slowT] === 0) h[H.slowPct] = 0;
  if (h[H.poisonT] === 0) h[H.toxic] = 0;
  if (h[H.chillT] === 0) h[H.chill] = 0;
  if (h[H.streakT] === 0) h[H.streak] = 0;
}

/** One loop per column, because a call per foe and timer costs far more. */
function countDown(timer: Int32Array): void {
  for (let i = 0; i < FOE_CAP; i++) if (timer[i]! > 0) timer[i] = timer[i]! - 1;
}

/** The same, and `value` ends with it. */
function countDownWith(timer: Int32Array, value: Int32Array): void {
  for (let i = 0; i < FOE_CAP; i++) {
    if (timer[i]! > 0) timer[i] = timer[i]! - 1;
    if (timer[i] === 0) value[i] = 0;
  }
}

/**
 * All countdowns of the foes except those of their attacks (`t`, `cd`) and of a push. Free places
 * may count too: a new foe starts at 0.
 */
export function runFoeTimers({ foe }: World): void {
  countDown(foe.burnT);
  countDownWith(foe.poisonT, foe.toxic);
  countDownWith(foe.slowT, foe.slowPct);
  countDownWith(foe.chillT, foe.chill);
  countDown(foe.confuseT);
  countDown(foe.crackT);
  countDown(foe.weakT);
  countDown(foe.freezeT);
  countDown(foe.stunT);
  countDown(foe.sleepT);
  const { freezeT, stunT, sleepT, immuneT } = foe;
  for (let i = 0; i < FOE_CAP; i++) {
    // Counts from the end of the stop, however that came.
    if (immuneT[i]! > 0 && freezeT[i] === 0 && stunT[i] === 0 && sleepT[i] === 0) {
      immuneT[i] = immuneT[i]! - 1;
    }
  }
}

/** Burn and poison. Everybody has a tick of their own for it, which a refresh does not move. */
export function runLosses(w: World): void {
  const { h, foe } = w;
  const tick = h[H.tick]!;
  // The tick at which foe `i` loses is known, so only every thirtieth foe is asked.
  const first = (LOSS_EVERY - (tick % LOSS_EVERY)) % LOSS_EVERY;
  for (let i = first; i < FOE_CAP; i += LOSS_EVERY) {
    if (foe.kind[i] === 0) continue;
    const boss = isBoss(foe.kind[i]!) ? BOSS_PART : 1;
    const poison = foe.toxic[i] ? TOXIC_PART : LOSS_PART;
    let loss = 0;
    if (foe.burnT[i]! > 0) loss += burnOf(w, i, lossOf(foe.maxHp[i]!, LOSS_PART * boss));
    if (foe.poisonT[i]! > 0) loss += lossOf(foe.maxHp[i]!, poison * boss);
    if (loss === 0) continue;
    emit(w, EV.loss, i, loss);
    loseFoeHp(w, i, loss);
  }
  if (tick % LOSS_EVERY !== 0) return;
  let loss = 0;
  if (h[H.burnT]! > 0) loss += lossOf(h[H.maxHp]!, LOSS_PART);
  if (h[H.poisonT]! > 0) loss += lossOf(h[H.maxHp]!, h[H.toxic] ? TOXIC_PART : LOSS_PART);
  if (loss === 0) return;
  emit(w, EV.loss, YOU, loss);
  loseHeroHp(w, loss);
}

/** After so many losses the fractions of {@link burnOf} begin again. */
const HUNDREDTHS = 100;

/**
 * What a burn takes from foe `i` this time, if it takes `loss` without a boon. A Fire boon makes it
 * more, and most foes lose only 1 or 2 HP at once: rounded each time, nothing of the boon would be
 * left. So the hundredths are spread over the losses, which are numbered by the clock.
 */
function burnOf({ h, gift }: World, i: number, loss: number): number {
  const each = loss * (100 + gift[GIFT['fire-first']]!);
  const n = idiv(h[H.tick]! + i, LOSS_EVERY) % HUNDREDTHS;
  return idiv((n + 1) * each, 100) - idiv(n * each, 100);
}

function lossOf(maxHp: number, part: number): number {
  return Math.max(1, idiv(maxHp, part));
}
