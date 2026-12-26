/**
 * What a hit does: yours on a foe with everything its type brings along, and theirs on you. Areas
 * and shots only find out who is hit.
 */
import { NO_SOURCE, SLOTS, isYours } from './boon-moves';
import { isBoss } from './codes';
import { damageToFoe, damageToHero, rollCrit, shareOf } from './damage';
import { EV, STATUS, YOU, emit } from './events';
import { TILE, headingOf, idiv } from './fixed';
import { GIFT } from './gifts';
import { FRONT_PCT, isFrontal, pierceShield } from './guard';
import { FOE_CAP, H, type World } from './layout';
import { addShield, drain, heal, loseFoeHp, loseHeroHp, recoil } from './health';
import { DODGE_SAFE_TICKS, DODGE_TICKS } from './hero';
import {
  SLOW_PCT,
  SLOW_TICKS,
  afflictFoe,
  burnFoe,
  chillFoe,
  confuseFoe,
  crackFoe,
  isHampered,
  lasting,
  paralyseFoe,
  poisonFoe,
  slowFoe,
  stunFoe,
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
/**
 * One cast fills your shield up to this and no further. Steel attacks come several times a second,
 * so a shield that piles up made standing still a good plan.
 */
const STEEL_MOST = 3;
/** A shield that breaks stuns everybody whose middle is so close, with four Rock boons. */
const BREAK_RANGE = 3 * TILE;

/** Units per tick and ticks of a push: 1.5 tiles in all. */
export const PUSH_SPEED = 192;
const PUSH_TICKS = 8;
/**
 * The Water boon of attack 1 works on foes whose middle is so close and only while they announce an
 * attack, which it breaks off. A push alone does not save you from anything, because what a foe has
 * announced hits where it was announced. It only carries foes out of reach of your own attacks: whoever
 * pushed everybody with every hit won fewer runs than somebody without the boon.
 */
export const WATER_FIRST_RANGE = 2.5 * TILE;

/** Nothing hurts you for so long after a hit. */
export const HURT_TICKS = 40;
/** What a perfect dodge takes off all cooldowns, and how long until the next one can. */
const PERFECT_GAIN = 30;
const PERFECT_COOLDOWN = 120;

/* ---------------------------------------------------------------- your hits */

/** What a damaging attack does when it goes off, whether it hits or not. */
export function castEffect(w: World, move: RiftMove): void {
  if (move.power === 0) return;
  if (move.type === 'steel') addShield(w, SHIELD_PCT, STEEL_MOST);
  if (move.type === 'flying') shorten(w.h, H.dodgeCd, FLYING_DODGE);
}

function shorten(h: Int32Array, timer: number, ticks: number): void {
  h[timer] = Math.max(0, h[timer]! - ticks);
}

/**
 * Your attack `slot`, or that of a boon from 4 on, hits foe `i` with `share` thousandths of its
 * damage. `first`: the first hit of this cast, on which everything hangs that must happen only once
 * per cast: the jump of a spark and a step of the Dragon row. Returns the HP the foe lost.
 */
export function hitFoe(w: World, i: number, slot: number, share: number, first: boolean): number {
  const move = w.attacks[slot]!;
  const { foe, gift } = w;
  let lost = 0;
  if (move.power > 0) {
    if (first && move.type === 'dragon') extendRow(w.h, slot, move);
    lost = strike(w, i, slot, move, share);
    // From where it stood, even if it fell.
    const jumps = first ? jumpsOf(w, slot, move) : 0;
    const jumped = jumps > 0 ? jump(w, i, slot, move, share, jumps) : 0;
    // What a move or its type drains comes only from the foe that was hit.
    const pct = move.drain + (move.type === 'grass' ? GRASS_DRAIN : 0);
    const rung = ringBell(w, lost + jumped);
    if (pct + rung > 0) drain(w, lost, pct, rung);
  }
  if (slot === 0 && gift[GIFT['grass-first']]! > 0) heal(w, gift[GIFT['grass-first']]!);
  if (foe.kind[i] === 0) return lost;
  if (move.power > 0) typeOnFoe(w, i, move);
  leaveMarks(w, i, slot, move);
  const { ailment } = move;
  if (ailment && w.rng.int(1, 100) <= ailment.chance) afflictFoe(w, i, ailment.id);
  return lost;
}

/**
 * Hundredths of a HP that the Shell Bell gives for so much damage. It rings for jumps and for the
 * attacks of boons too: it asks for damage, not for an attack.
 */
function ringBell({ gift }: World, damage: number): number {
  const perHp = gift[GIFT['shell-bell']]!;
  return perHp > 0 ? idiv(damage * 100, perHp) : 0;
}

/** To how many others the first hit of a cast jumps. */
function jumpsOf({ gift }: World, slot: number, move: RiftMove): number {
  const own = move.type === 'electric' ? JUMPS : 0;
  if (!isYours(slot)) return own;
  return own + gift[slot === 0 ? GIFT['electric-first'] : GIFT['electric-others']]!;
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
  let part = idiv(share * (hero.mods.damagePct + bonusOf(w, i, slot)), 100);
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
  return loseFoeHp(w, i, pierceShield(w, i, damage), slot);
}

/** What boons and items add to the damage of this hit, percent; all of it is added up. */
function bonusOf(w: World, i: number, slot: number): number {
  const { h, foe, gift } = w;
  let pct = slot === 0 ? gift[GIFT['rock-first']]! : 0;
  if (foe.burnT[i]! > 0) pct += gift[GIFT['fire-passive']]!;
  if (gift[GIFT['ice-passive']]! > 0 && isHampered(w, i)) pct += gift[GIFT['ice-passive']]!;
  // A patch that still lies there is not the attack you repeat.
  if (h[H.lastSlot] === slot + 1) pct += gift[GIFT.metronome]! * h[H.sameCount]!;
  return pct;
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
  switch (move.type) {
    case 'fire':
      return burnFoe(w, i);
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
    // Water, Grass, Ground, Ice: below. Normal, Dragon, Dark: in the damage. Electric: jumps.
    // Steel, Flying: per cast. Bug, Ghost: in how their shots and lanes move.
    default:
  }
}

/**
 * What the type and your boons both can do: slow, push, chill. They are added up, so that a boon is
 * worth something for an attack of its own family too. Then what only boons do.
 */
function leaveMarks(w: World, i: number, slot: number, move: RiftMove): void {
  const { h, gift } = w;
  const type = move.power > 0 ? move.type : null;
  const first = slot === 0;
  const others = slot > 0 && slot < SLOTS;

  let slow = type === 'grass' || type === 'ground' ? SLOW_TICKS : 0;
  let push = type === 'water' ? PUSH_TICKS : 0;
  let chills = type === 'ice' ? 1 : 0;
  if (first) {
    if (gift[GIFT['water-first']]! > 0 && isWindingUp(w, i) && isNear(w, i, WATER_FIRST_RANGE)) {
      push += gift[GIFT['water-first']]!;
      interrupt(w, i);
    }
    chills += gift[GIFT['ice-first']]!;
    if (gift[GIFT['fire-first']]! > 0) burnFoe(w, i);
  } else if (others) {
    slow += gift[GIFT['grass-others']]!;
    chills += gift[GIFT['ice-others']]!;
    if (gift[GIFT['rock-others']]! > 0) stunFoe(w, i, gift[GIFT['rock-others']]!);
  }
  if (slow > 0) slowFoe(w, i, SLOW_PCT, slow, STATUS.slow);
  if (push > 0) pushFoe(w, i, push);
  if (chills > 0) chillFoe(w, i, chills);
  // Somebody who cannot be paralysed does not use it up.
  if (h[H.nextHit]! > 0 && isYours(slot) && paralyseFoe(w, i)) h[H.nextHit] = h[H.nextHit]! - 1;
}

/** Whether the middle of foe `i` is at most `range` units from yours. */
function isNear({ h, foe }: World, i: number, range: number): boolean {
  const dx = foe.x[i]! - h[H.x]!;
  const dy = foe.y[i]! - h[H.y]!;
  return dx * dx + dy * dy <= range * range;
}

/** Away from you, whatever hit it. Bosses stand firm. */
function pushFoe({ h, foe, gift }: World, i: number, ticks: number): void {
  if (isBoss(foe.kind[i]!)) return;
  foe.pushH[i] = headingOf(foe.x[i]! - h[H.x]!, foe.y[i]! - h[H.y]!);
  foe.pushT[i] = idiv(ticks * (100 + gift[GIFT.water2]!), 100);
}

/** A push ends at a wall, and with a Water boon that hurts. */
export function hitWall(w: World, i: number): void {
  const damage = w.gift[GIFT['water-passive']]!;
  w.foe.pushT[i] = 0;
  emit(w, EV.hit, i, damage);
  loseFoeHp(w, i, pierceShield(w, i, damage), NO_SOURCE);
}

/**
 * The nearest others around the foe that was hit; the lower index on a tie. Returns the HP they
 * lost.
 */
function jump(
  w: World,
  from: number,
  slot: number,
  move: RiftMove,
  share: number,
  jumps: number,
): number {
  const { foe, gift } = w;
  const pct = gift[GIFT.electric2]! || JUMP_SHARE;
  let lost = 0;
  let last = -1;
  let lastSquare = -1;
  for (let n = 0; n < jumps; n++) {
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
    if (next < 0) break;
    last = next;
    lastSquare = nearest;
    emit(w, EV.jump, next, from);
    lost += strike(w, next, slot, move, idiv(share * pct, 100));
  }
  return lost;
}

/** Recoil of one cast; see `recoil`. */
export function payRecoil(w: World, slot: number, hardest: number): void {
  const pct = w.attacks[slot]!.recoil;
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
    if (h[H.shield] === 0 && w.gift[GIFT.rock4]! > 0) stunAround(w, w.gift[GIFT.rock4]!);
  }
  loseHeroHp(w, damage - blocked);
  h[H.invulnT] = lasting(HURT_TICKS);
  typeOnHero(w, type);
  return true;
}

/** Your shield breaks, and everybody near you is stunned. */
function stunAround(w: World, ticks: number): void {
  for (let i = 0; i < FOE_CAP; i++) {
    if (w.foe.kind[i] !== 0 && isNear(w, i, BREAK_RANGE)) stunFoe(w, i, ticks);
  }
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
