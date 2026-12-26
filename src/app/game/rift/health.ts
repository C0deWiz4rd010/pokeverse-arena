/** Every change of HP, yours and those of the foes, and what happens at 0. */
import { leaveRemains } from './boon-attacks';
import { NO_SOURCE } from './boon-moves';
import { EV, YOU, emit } from './events';
import { idiv } from './fixed';
import { GIFT } from './gifts';
import { DRAIN_CAP_PCT } from './kit';
import { H, SHOT_CAP, type World } from './layout';
import { dropAreas } from './warnings';

/**
 * Takes HP from a foe and returns how many it really had left to lose. `source` = the attack that
 * did it.
 */
export function loseFoeHp(w: World, i: number, amount: number, source: number = NO_SOURCE): number {
  const { h, foe } = w;
  const lost = Math.min(amount, foe.hp[i]!);
  foe.hp[i] = foe.hp[i]! - lost;
  h[H.dealt] = h[H.dealt]! + lost;
  if (foe.hp[i] === 0) defeat(w, i, source);
  return lost;
}

/** The place in the pool is free at once; place and number stay readable until somebody takes it. */
function defeat(w: World, i: number, source: number): void {
  const { h, foe } = w;
  emit(w, EV.defeat, i, foe.kind[i]!);
  foe.kind[i] = 0;
  h[H.alive] = h[H.alive]! - 1;
  h[H.kills] = h[H.kills]! + 1;
  h[H.pointsLeft] = h[H.pointsLeft]! - foe.points[i]!;
  dropAreas(w, i);
  releaseShots(w, i);
  leaveRemains(w, i, source);
}

/** Shots that follow a foe know only its place, which somebody else may take before they look again. */
function releaseShots({ shot }: World, foe: number): void {
  for (let n = 0; n < SHOT_CAP; n++) if (shot.homing[n] === foe + 1) shot.homing[n] = 0;
}

/** Takes HP from you, not below 0. The end of the tick decides what that means. */
export function loseHeroHp(w: World, amount: number): void {
  const { h } = w;
  const lost = Math.min(amount, h[H.hp]!);
  h[H.hp] = h[H.hp]! - lost;
  h[H.taken] = h[H.taken]! + lost;
}

/**
 * Heals `pct` percent of the damage one hit has done and `more` hundredths of a HP, but in all at
 * most {@link DRAIN_CAP_PCT} percent of your maximum, before the healing bonus.
 */
export function drain(w: World, damage: number, pct: number, more = 0): void {
  const most = w.h[H.maxHp]! * DRAIN_CAP_PCT;
  heal(w, Math.min(damage * pct + more, most));
}

/**
 * `hundredths` of a HP and your healing bonus on top. Whoever fell earlier in this tick stays down.
 *
 * What is less than a whole HP is kept for the next time, otherwise small hits would never heal:
 * `healFrac` holds the hundredths (0–99) and, times 100, the hundredths of those. The second part is
 * there only with a bonus, and without it 10 % more of 7 hundredths would be nothing.
 */
export function heal(w: World, hundredths: number): void {
  const { h, hero } = w;
  if (h[H.hp] === 0) return;
  const room = h[H.maxHp]! - h[H.hp]!;
  const kept = h[H.healFrac]!;
  const finest = hundredths * hero.mods.healPct + idiv(kept, 100);
  const sum = (kept % 100) + idiv(finest, 100);
  const whole = Math.min(room, idiv(sum, 100));
  // Nothing is saved up while there is nothing to heal.
  h[H.healFrac] = whole === room ? 0 : sum - whole * 100 + (finest % 100) * 100;
  if (whole === 0) return;
  h[H.hp] = h[H.hp]! + whole;
  emit(w, EV.heal, YOU, whole);
}

/** The largest shield, percent of your maximum HP. */
const SHIELD_MOST = 15;

/** The same for you: two Rock boons let shields that add up grow larger. */
export function shieldMost({ gift }: World): number {
  return SHIELD_MOST + gift[GIFT.rock2]!;
}

/** Adds a shield of `pct` percent of your maximum HP, up to `mostPct` percent in all. */
export function addShield(w: World, pct: number, mostPct: number): void {
  const { h } = w;
  const before = h[H.shield]!;
  const most = idiv(h[H.maxHp]! * mostPct, 100);
  const after = Math.min(most, before + idiv(h[H.maxHp]! * pct, 100));
  if (after <= before) return;
  h[H.shield] = after;
  emit(w, EV.shield, YOU, after - before);
}

/**
 * The most that the recoil of one cast takes, percent of your maximum HP. With 10 one Double-Edge
 * could cost more than a hit you did not see coming.
 */
const RECOIL_CAP_PCT = 3;

/**
 * Recoil for one cast, by its hardest hit. Counted per foe and without a limit, one Double-Edge
 * into a group would cost more HP than you have. It never takes the last one.
 */
export function recoil(w: World, hardest: number, pct: number): void {
  const { h } = w;
  const most = Math.min(idiv(h[H.maxHp]! * RECOIL_CAP_PCT, 100), h[H.hp]! - 1);
  const lost = Math.min(most, idiv(hardest * pct, 100));
  if (lost <= 0) return;
  emit(w, EV.loss, YOU, lost);
  loseHeroHp(w, lost);
}
