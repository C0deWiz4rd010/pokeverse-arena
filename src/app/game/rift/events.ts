/**
 * What happened in a tick, for picture and sound. Events are never read by the simulation and not
 * hashed. `stepWorld` starts the list anew, so read it after every single tick.
 *
 * Each event has {@link EVENT_SIZE} numbers: code, who, value, x, y. `who` is the index of a foe or
 * {@link YOU}; x and y say where that was.
 *
 * If a tick has more events than places, one that matters more takes the place of the latest of
 * those that matter least; the others stay in the order in which they happened. First comes what
 * happens to you or you do, `down` among it, and a new phase of the boss, then defeats, your heals
 * and new warnings, then the hits, status, jumps and losses of foes. In a room of 28 foes only the last ones can be missing.
 */
import { EVENT_CAP, EVENT_SIZE, H, type World } from './layout';

/** Column `who` for your Pokémon. */
export const YOU = -1;

export const EV = {
  /** An attack hit; value = damage (for you: before the shield). */
  hit: 1,
  /** The same, but a critical hit; comes instead of `hit`. */
  crit: 2,
  /** HP lost to a burn or poison, or your recoil; value = HP. */
  loss: 3,
  /** A new status, not one that is only refreshed; value = {@link STATUS}. */
  status: 4,
  /** You start to roll; value = direction. */
  dodge: 5,
  /** A dodge that avoided a hit. */
  perfect: 6,
  /** Your attack goes off, after its wind-up; value = 0–3. */
  cast: 7,
  /** A foe fell; value = its kind. The place in the pool is free from now on. */
  defeat: 8,
  /** You got HP back; value = HP. */
  heal: 9,
  /** You got a shield; value = HP it can take in addition. */
  shield: 10,
  /** A shield took a hit or a part of it, yours or that of an elite; value = HP. */
  block: 11,
  /** You broke off the attack a foe was preparing. */
  interrupt: 12,
  /** A spark jumped to this foe; its `hit` follows. Value = index of the foe it came from. */
  jump: 13,
  /** You have no HP left. */
  down: 14,
  /** A foe announces an attack, to be heard as well as seen; value = its kind. */
  warn: 15,
  /** The front of a guard takes most of the hit that follows. */
  guard: 16,
  /** A wave begins; value = its number, from 1. */
  wave: 17,
  /** Everybody is defeated and nobody comes any more. */
  cleared: 18,
  /** The Focus Sash holds you up; value = HP you have now. Comes instead of `down`. */
  sash: 19,
  /** You get up again, once per run; value = HP you have now. Comes instead of `down`. */
  revive: 20,
  /** `who` is the boss: value 1 = it steps out of its rift, 2 = it is down to half its HP. */
  phase: 21,
} as const;

/** Values of {@link EV.status}. */
export const STATUS = {
  burn: 1,
  poison: 2,
  toxic: 3,
  paralysis: 4,
  freeze: 5,
  sleep: 6,
  confusion: 7,
  slow: 8,
  crack: 9,
  weak: 10,
  stun: 11,
} as const;

/** How much an event matters when places are short. Heals can come once per foe that was hit. */
function rankOf(code: number, who: number): number {
  if (code === EV.defeat || code === EV.heal || code === EV.warn) return 1;
  return who === YOU || code === EV.phase ? 2 : 0;
}

/** Takes out the latest of the events that matter least, if this one matters more. */
function makeRoom(w: World, code: number, who: number): boolean {
  const { ev } = w;
  const rank = rankOf(code, who);
  for (let low = 0; low < rank; low++) {
    for (let at = (w.evN - 1) * EVENT_SIZE; at >= 0; at -= EVENT_SIZE) {
      if (rankOf(ev[at]!, ev[at + 1]!) !== low) continue;
      ev.copyWithin(at, at + EVENT_SIZE, w.evN * EVENT_SIZE);
      w.evN--;
      return true;
    }
  }
  return false;
}

export function emit(w: World, code: number, who: number, value: number): void {
  if (w.evN >= EVENT_CAP && !makeRoom(w, code, who)) return;
  const { ev, h, foe } = w;
  const at = w.evN * EVENT_SIZE;
  ev[at] = code;
  ev[at + 1] = who;
  ev[at + 2] = value;
  ev[at + 3] = who === YOU ? h[H.x]! : foe.x[who]!;
  ev[at + 4] = who === YOU ? h[H.y]! : foe.y[who]!;
  w.evN++;
}
