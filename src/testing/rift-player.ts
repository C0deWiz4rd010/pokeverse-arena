/**
 * Who plays whole runs of Rift Hunter: the bots of `rift-bot.ts` with two rules for their buttons
 * that everybody finds out in the first run. A bot holds all buttons all the time, and without the
 * rules it dashes into warnings and pays recoil down to its last HP, so that Pokémon with such
 * attacks look far weaker than they are.
 *
 * - The **walker** is the good bot that never dodges. It stands for a good player.
 * - The good bot itself never misses a dodge. It only proves that every attack can be avoided.
 * - The simple bot stands for somebody who looks up late.
 *
 * The fights of zone 1 alone (`playRooms`) are played without the rules, as they were in D-4.
 */
import { decodeInput, encodeInput } from '../app/game/rift/input';
import { TILE } from '../app/game/rift/fixed';
import type { RiftMove } from '../app/game/rift/types';
import { AREA_CAP, H, type World } from '../app/game/rift/world';
import { createBot, type Bot, type BotId } from './rift-bot';
import { isWarning } from './rift-ways';

/** `still` stands where it is and holds all attack buttons: that must never be a way to win. */
export type PlayerId = BotId | 'walker' | 'still';
export const PLAYER_IDS: readonly PlayerId[] = ['simple', 'good', 'walker', 'still'];

/** Ticks after which a player has seen a warning. */
const SEEN_AFTER = 12;
/** No dash with a warning so close to the end of it: the way of a dash and a bit, and its size. */
const DASH_ROOM = 3.5 * TILE;
const SIZE_MOST = 5 * TILE;
/** No attack with recoil below so many percent of the maximum HP. */
const RECOIL_FROM_PCT = 60;

/** Whether a warning that you have seen is so close that a dash could end in it. */
function isDashRisky(w: World): boolean {
  const { h, area } = w;
  for (let i = 0; i < AREA_CAP; i++) {
    if (!isWarning(w, i) || area.windupMax[i]! - area.windup[i]! < SEEN_AFTER) continue;
    const reach = DASH_ROOM + Math.min(area.a[i]!, SIZE_MOST);
    if ((area.x[i]! - h[H.x]!) ** 2 + (area.y[i]! - h[H.y]!) ** 2 < reach ** 2) return true;
  }
  return false;
}

/** The bot with the two rules for its buttons. */
export function withButtonRules(bot: Bot): Bot {
  return (w) => {
    const input = decodeInput(bot(w));
    const { h, hero } = w;
    const isRisky = isDashRisky(w);
    const isLow = h[H.hp]! * 100 < h[H.maxHp]! * RECOIL_FROM_PCT;
    const isLeftOut = ({ shape, recoil }: RiftMove): boolean =>
      (isRisky && shape === 'dash') || (isLow && recoil > 0);
    const attacks = hero.moves.reduce(
      (all, move, slot) => (isLeftOut(move) ? all & ~(1 << slot) : all),
      input.attacks,
    );
    return encodeInput({ ...input, attacks });
  };
}

function walker(): Bot {
  const good = createBot('good');
  return (w) => encodeInput({ ...decodeInput(good(w)), dodge: false });
}

const STILL = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 15 });

/** A new player for one room. `late` as in {@link createBot}, for the simple bot only. */
export function createPlayer(id: PlayerId, late?: number): Bot {
  if (id === 'still') return () => STILL;
  return withButtonRules(id === 'walker' ? walker() : createBot(id, late));
}
