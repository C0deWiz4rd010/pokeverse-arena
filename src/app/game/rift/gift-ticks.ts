/** What boons, sets and items do by the clock or at the last moment. */
import { aimAt } from './attack';
import { strikeBolt } from './boon-attacks';
import { SET_VALUES } from './boons';
import { HURT_TICKS } from './effects';
import { EV, YOU, emit } from './events';
import { idiv } from './fixed';
import { GIFT } from './gifts';
import { heal } from './health';
import { LEFTOVERS_EVERY } from './items';
import { H, type World } from './layout';
import { SHOT_RANGE } from './shots';
import { lasting } from './status';

/** After getting up you have a moment to get out of what felled you. */
const REVIVE_SAFE_TICKS = 90;

/**
 * Part of a tick, after your attacks: a bite of the Leftovers and the bolt. A bolt that is ready
 * waits for a foe in range. `boltT` = ticks until the next one is.
 */
export function runGifts(w: World): void {
  const { h, gift } = w;
  const bite = gift[GIFT.leftovers]!;
  if (bite > 0 && h[H.tick]! % LEFTOVERS_EVERY === 0) {
    // One percent of the maximum HP is as many hundredths of a HP.
    heal(w, h[H.maxHp]! * bite);
  }
  if (gift[GIFT.electric4] === 0) return;
  if (h[H.boltT]! > 0) {
    h[H.boltT] = h[H.boltT]! - 1;
    return;
  }
  const target = aimAt(w, SHOT_RANGE, false);
  if (target < 0) return;
  strikeBolt(w, target);
  h[H.boltT] = SET_VALUES.electric4Every - 1;
}

/**
 * The end of a tick in which you lost your last HP: the Focus Sash first, once per room, then the
 * four Grass boons, once per run. Both end a burn and a poison, or those would finish it off at once.
 */
export function saveHero(w: World): void {
  const { h, gift } = w;
  const sash = gift[GIFT['focus-sash']]!;
  const rise = gift[GIFT.grass4]!;
  if (sash > 0 && h[H.beltUsed] === 0) {
    h[H.beltUsed] = 1;
    comeBack(w, EV.sash, sash, HURT_TICKS);
  } else if (rise > 0 && h[H.revived] === 0) {
    h[H.revived] = 1;
    comeBack(w, EV.revive, Math.max(1, idiv(h[H.maxHp]! * rise, 100)), REVIVE_SAFE_TICKS);
  }
}

function comeBack(w: World, event: number, hp: number, safe: number): void {
  const { h } = w;
  h[H.hp] = hp;
  h[H.burnT] = h[H.poisonT] = h[H.toxic] = 0;
  h[H.invulnT] = Math.max(h[H.invulnT]!, lasting(safe));
  emit(w, event, YOU, hp);
}
