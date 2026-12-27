/**
 * What you feel of a fight, on a device that can vibrate: that you are hurt, that you are down, and
 * that a boss sets foot on the ground. All of it can be seen and heard too.
 */
import { EV, YOU } from '../../game/rift/events';
import { EVENT_SIZE, type World } from '../../game/rift/world';
import { BossLands } from './boss-lands';

/** Milliseconds on and off. */
const PATTERNS = {
  hurt: [35],
  boss: [60],
  down: [90, 60, 160],
} as const;
type Feeling = keyof typeof PATTERNS;

/** Several hits in a row are one feeling, not a drill. */
const GAP_MS = 220;

export function buzzFor(feeling: Feeling): void {
  try {
    navigator.vibrate?.([...PATTERNS[feeling]]);
  } catch {
    // Some browsers refuse before the page was touched.
  }
}

export class RiftBuzz {
  private last = -Infinity;
  private readonly lands = new BossLands();

  constructor(
    private readonly on: () => boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** After every tick, because the next one starts the list of events anew. */
  ticked(w: World): void {
    const landed = this.lands.ticked(w);
    if ((w.evN === 0 && !landed) || !this.on()) return;
    let feeling: Feeling | null = landed ? 'boss' : null;
    for (let n = 0; n < w.evN; n++) {
      const code = w.ev[n * EVENT_SIZE]!;
      if (code === EV.phase) feeling ??= 'boss';
      if (w.ev[n * EVENT_SIZE + 1] !== YOU) continue;
      if (code === EV.hit || code === EV.crit) feeling = 'hurt';
      if (code === EV.down) {
        feeling = 'down';
        break;
      }
    }
    if (!feeling || (feeling !== 'down' && this.now() - this.last < GAP_MS)) return;
    this.last = this.now();
    buzzFor(feeling);
  }
}
