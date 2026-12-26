/** What boons, sets and items add to the moment in which you attack or dodge. */
import { leaveTraces, sendWave } from './boon-attacks';
import { DODGE_BOON_EVERY, SET_VALUES } from './boons';
import { SOURCE } from './boon-moves';
import { EV, YOU, emit } from './events';
import { DODGES, GIFT } from './gifts';
import { addShield, loseHeroHp } from './health';
import { METRONOME_MOST } from './items';
import { H, type World } from './layout';

/** Only attack 4 pays for the Life Orb: with all three slow ones it cost more than it gave. */
const ORB_SLOT = 3;

/** Your attack `slot` goes off towards `heading`; its hits come later. */
export function castGifts(w: World, slot: number, heading: number): void {
  const { h, gift } = w;
  if (gift[GIFT['life-orb']]! > 0 && slot === ORB_SLOT) payOrb(w);
  if (gift[GIFT.metronome]! > 0) {
    const again = h[H.lastSlot] === slot + 1;
    h[H.sameCount] = again ? Math.min(METRONOME_MOST, h[H.sameCount]! + 1) : 0;
    h[H.lastSlot] = slot + 1;
  }
  if (gift[GIFT.water4]! > 0) {
    h[H.castCount] = (h[H.castCount]! + 1) % SET_VALUES.water4Every;
    if (h[H.castCount] === 0) sendWave(w, SOURCE.wave, heading);
  }
}

/** One HP, but never the last one. */
function payOrb(w: World): void {
  if (w.h[H.hp]! <= 1) return;
  emit(w, EV.loss, YOU, 1);
  loseHeroHp(w, 1);
}

/**
 * You begin to roll towards `heading`. All boons of the dodge share one pause: otherwise they would be
 * worth ten times as much to whoever rolls all the time as to whoever rolls when it matters.
 */
export function dodgeGifts(w: World, heading: number): void {
  const { h, gift } = w;
  if (gift[DODGES] === 0 || h[H.dodgeGiftT]! > 0) return;
  h[H.dodgeGiftT] = DODGE_BOON_EVERY;
  const charges = gift[GIFT['electric-dodge']]!;
  if (charges > 0) h[H.nextHit] = charges;
  const shield = gift[GIFT['rock-dodge']]!;
  // Only filled up to its own value and never piled up, whatever other shields you have.
  if (shield > 0) addShield(w, shield, shield);
  leaveTraces(w, heading);
}
