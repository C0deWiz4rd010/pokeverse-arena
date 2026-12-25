/**
 * What a hit does: yours on a foe with everything its type brings along, and theirs on you. Areas
 * and shots only find out who is hit.
 */
import { isBoss } from './codes';
import { damageToFoe, damageToHero, rollCrit, shareOf } from './damage';
import { EV, STATUS, YOU, emit } from './events';
import { TILE, headingOf, idiv } from './fixed';
import { FRONT_PCT, isFrontal, pierceShield } from './guard';
import { FOE_CAP, H, type World } from './layout';
import { addShield, drain, loseFoeHp, loseHeroHp, recoil } from './health';
import { DODGE_SAFE_TICKS, DODGE_TICKS } from './hero';
import {
  SLOW_PCT,
  SLOW_TICKS,
  afflictFoe,
  burnFoe,
  chillFoe,
  confuseFoe,
  crackFoe,
  lasting,
  poisonFoe,
  slowFoe,
  typeOnHero,
  weakenFoe,
} from './status';
import type { RiftMove } from './types';
import { interrupt, isWindingUp } from './warnings';

/* What the types do; percent unless another unit is named. */
const NORMAL_CRIT_EVERY = 4;
const JUMPS = 2;
const JUMP_RANGE = 3 * TILE;
const JUMP_SHARE = 50;
const GRASS_DRAIN = 6;
const FLYING_DODGE = 10;
const CRACK_BONUS = 15;
const STREAK_BONUS = 6;
const STREAK_MAX = 5;
/** After the attack could have gone off again, so that slow attacks can keep a row too. */
const STREAK_TICKS = 120;
const DARK_BONUS = 50;
const SLEEP_BONUS = 50;
const SHIELD_PCT = 3;
const SHIELD_MOST = 15;

/** Units per tick and ticks of a push: 1.5 tiles in all. */
export const PUSH_SPEED = 192;
const PUSH_TICKS = 8;

/** Nothing hurts you for so long after a hit. */
export const HURT_TICKS = 40;
/** What a perfect dodge takes off all cooldowns, and how long until the next one can. */
const PERFECT_GAIN = 30;
const PERFECT_COOLDOWN = 120;

/* ---------------------------------------------------------------- your hits */

/** What a damaging attack does when it goes off, whether it hits or not. */
export function castEffect(w: World, move: RiftMove): void {
  if (move.power === 0) return;
  if (move.type === 'steel') addShield(w, SHIELD_PCT, SHIELD_MOST);
  if (move.type === 'flying') shorten(w.h, H.dodgeCd, FLYING_DODGE);
}

function shorten(h: Int32Array, timer: number, ticks: number): void {
  h[timer] = Math.max(0, h[timer]! - ticks);
}

/**
 * Your attack `slot` hits foe `i` with `share` thousandths of its damage. `first`: the first hit of
 * this cast, on which everything hangs that must happen only once per cast: the jump of a spark and
 * a step of the Dragon row. Returns the HP the foe lost.
 */
export function hitFoe(w: World, i: number, slot: number, share: number, first: boolean): number {
  const move = w.hero.moves[slot]!;
  const { foe } = w;
  let lost = 0;
  if (move.power > 0) {
    if (first && move.type === 'dragon') extendRow(w.h, slot, move);
    lost = strike(w, i, slot, move, share);
    const pct = move.drain + (move.type === 'grass' ? GRASS_DRAIN : 0);
    if (pct > 0) drain(w, lost, pct);
    // From where it stood, even if it fell.
    if (first && move.type === 'electric') jump(w, i, slot, move, share);
    if (foe.kind[i] === 0) return lost;
    typeOnFoe(w, i, move);
  }
  const { ailment } = move;
  if (ailment && w.rng.int(1, 100) <= ailment.chance) afflictFoe(w, i, ailment.id);
  return lost;
}

/** One more step of the Dragon row, which now lasts until this attack has had its next chance. */
function extendRow(h: Int32Array, slot: number, move: RiftMove): void {
  const again = h[H.cd0 + slot]! + move.windup;
  h[H.streak] = Math.min(STREAK_MAX + 1, h[H.streak]! + 1);
  // A quick attack does not shorten the row that a slow one keeps up.
  h[H.streakT] = Math.max(h[H.streakT]!, lasting(again + STREAK_TICKS));
}

/** Damage alone, with all bonuses. */
function strike(w: World, i: number, slot: number, move: RiftMove, share: number): number {
  const { h, foe, hero } = w;
  let part = idiv(share * hero.mods.damagePct, 100);
  if (move.type === 'dragon') part = plus(part, STREAK_BONUS * Math.max(0, h[H.streak]! - 1));
  if (move.type === 'dark' && isWindingUp(w, i)) part = plus(part, DARK_BONUS);
  if (foe.crackT[i]! > 0) part = plus(part, CRACK_BONUS);
  if (isFrontal(w, i)) {
    part = idiv(part * FRONT_PCT, 100);
    emit(w, EV.guard, i, 0);
  }
  if (foe.sleepT[i]! > 0) {
    part = plus(part, SLEEP_BONUS);
    foe.sleepT[i] = 0;
  }
  const crit = isCrit(w, move);
  const damage = shareOf(damageToFoe(w, i, slot, crit), part);
  emit(w, crit ? EV.crit : EV.hit, i, damage);
  return loseFoeHp(w, i, pierceShield(w, i, damage));
}

function plus(part: number, pct: number): number {
  return idiv(part * (100 + pct), 100);
}

/** Luck is asked in every case, so that the fourth hit does not shift the luck of all later ones. */
function isCrit(w: World, move: RiftMove): boolean {
  const { h, hero } = w;
  const lucky = rollCrit(w, hero.mods.critPct);
  if (move.type !== 'normal') return lucky;
  h[H.hits] = (h[H.hits]! + 1) % NORMAL_CRIT_EVERY;
  return lucky || h[H.hits] === 0;
}

function typeOnFoe(w: World, i: number, move: RiftMove): void {
  const { h, foe } = w;
  switch (move.type) {
    case 'fire':
      return burnFoe(w, i);
    case 'water':
      return pushFoe(w, i, headingOf(foe.x[i]! - h[H.x]!, foe.y[i]! - h[H.y]!), PUSH_TICKS);
    case 'grass':
    case 'ground':
      return slowFoe(w, i, SLOW_PCT, SLOW_TICKS, STATUS.slow);
    case 'ice':
      return chillFoe(w, i, 1);
    case 'fighting':
      return interrupt(w, i);
    case 'poison':
      return poisonFoe(w, i, false);
    case 'psychic':
      return confuseFoe(w, i);
    case 'rock':
      return crackFoe(w, i);
    case 'fairy':
      return weakenFoe(w, i);
    // Normal, Dragon, Dark: in the damage. Electric: jumps. Steel, Flying: per cast. Bug, Ghost:
    // in how their shots and lanes move.
    default:
  }
}

/** Away from you, whatever hit it. Bosses stand firm. */
function pushFoe({ foe }: World, i: number, heading: number, ticks: number): void {
  if (isBoss(foe.kind[i]!)) return;
  foe.pushH[i] = heading;
  foe.pushT[i] = ticks;
}

/** The nearest others around the foe that was hit; the lower index on a tie. */
function jump(w: World, from: number, slot: number, move: RiftMove, share: number): void {
  const { foe } = w;
  let last = -1;
  let lastSquare = -1;
  for (let n = 0; n < JUMPS; n++) {
    let next = -1;
    let nearest = JUMP_RANGE * JUMP_RANGE + 1;
    for (let i = 0; i < FOE_CAP; i++) {
      if (i === from || foe.kind[i] === 0) continue;
      const dx = foe.x[i]! - foe.x[from]!;
      const dy = foe.y[i]! - foe.y[from]!;
      // Rooms are small enough for the square, see `world.spec.ts`.
      const square = dx * dx + dy * dy;
      // Only what comes after the last one in this order.
      if (square < lastSquare || (square === lastSquare && i <= last)) continue;
      if (square < nearest) {
        nearest = square;
        next = i;
      }
    }
    if (next < 0) return;
    last = next;
    lastSquare = nearest;
    emit(w, EV.jump, next, from);
    strike(w, next, slot, move, idiv(share * JUMP_SHARE, 100));
  }
}

/** Recoil of one cast; see `recoil`. */
export function payRecoil(w: World, slot: number, hardest: number): void {
  const pct = w.hero.moves[slot]!.recoil;
  if (pct > 0 && hardest > 0) recoil(w, hardest, pct);
}

/* --------------------------------------------------------------- their hits */

/** Whether you are in the first ticks of a dodge, in which nothing hurts. */
function isDodging(h: Int32Array): boolean {
  return h[H.dodgeT]! > DODGE_TICKS - DODGE_SAFE_TICKS;
}

/**
 * An attack of a foe reaches you. `strength` is what the attacker still deals in percent. Returns
 * whether it hit; what you avoid or are protected from goes past you.
 */
export function hitHero(
  w: World,
  species: number,
  type: number,
  power: number,
  strength: number,
): boolean {
  const { h, hero } = w;
  if (h[H.invulnT]! > 0) {
    if (isDodging(h)) perfectDodge(w);
    return false;
  }
  const crit = rollCrit(w, 100);
  const raw = damageToHero(w, species, type, power, crit);
  const damage = shareOf(raw, idiv(strength * hero.mods.takenPct, 10));
  emit(w, crit ? EV.crit : EV.hit, YOU, damage);
  const blocked = Math.min(h[H.shield]!, damage);
  if (blocked > 0) {
    h[H.shield] = h[H.shield]! - blocked;
    emit(w, EV.block, YOU, blocked);
  }
  loseHeroHp(w, damage - blocked);
  h[H.invulnT] = lasting(HURT_TICKS);
  typeOnHero(w, type);
  return true;
}

/** All cooldowns, that of the dodge too. */
const COOLDOWNS = [H.cd0, H.cd1, H.cd2, H.cd3, H.dodgeCd];

function perfectDodge(w: World): void {
  const { h } = w;
  if (h[H.perfectCd]! > 0) return;
  h[H.perfectCd] = PERFECT_COOLDOWN;
  for (let i = 0; i < COOLDOWNS.length; i++) shorten(h, COOLDOWNS[i]!, PERFECT_GAIN);
  emit(w, EV.perfect, YOU, 0);
}
