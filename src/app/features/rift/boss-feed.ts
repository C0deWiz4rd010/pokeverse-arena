/**
 * What the page calls out in the room of a boss: who comes, that its second phase begins, and that
 * it is defeated. Each is said once. The first two come with a hint that helps now. Of the second
 * phase there is little time to read before it attacks, so its hint is a small line of its own, away
 * from the fight, and stays longer than the large words.
 */
import { signal } from '@angular/core';
import { FOE_STATE, isBoss } from '../../game/rift/codes';
import { bossOf } from '../../game/rift/bosses';
import { EV } from '../../game/rift/events';
import { TICK_RATE } from '../../game/rift/fixed';
import type { BossId } from '../../game/rift/types';
import { EVENT_SIZE, H, type World } from '../../game/rift/world';

export interface BossCall {
  readonly kind: 'comes' | 'second' | 'defeated';
  readonly id: BossId;
  /** On which side of you the words are: never on that of the boss, or they would hide it. */
  readonly side: 'above' | 'below';
}

/** Whoever keeps away from the boss is not attacked, and has read it by then. */
export const CALL_TICKS = 4 * TICK_RATE;
/** The small line about the second phase stays so long, whatever the boss does. */
export const HINT_TICKS = 4 * TICK_RATE;

export class BossFeed {
  private readonly shown = signal<BossCall | null>(null);
  readonly call = this.shown.asReadonly();
  /** The boss whose second phase the small line is about. */
  private readonly hinted = signal<BossId | null>(null);
  readonly hint = this.hinted.asReadonly();
  private left = 0;
  private hintLeft = 0;

  /** A room begins. The countdown before it is time to read. */
  enter({ h, room }: World): void {
    this.shown.set(null);
    this.hinted.set(null);
    // Its rift will open as far from the one edge as you start from the other.
    const isAbove = room.spawn[1] * 2 >= room.h - 1;
    if (room.boss && h[H.tick] === 0) this.say('comes', room.boss, isAbove);
  }

  /** After every tick, because the next one forgets its events. */
  ticked(w: World): void {
    const id = w.room.boss;
    if (!id) return;
    if (this.left > 0 && --this.left === 0) this.shown.set(null);
    if (this.hintLeft > 0 && --this.hintLeft === 0) this.hinted.set(null);
    for (let n = 0; n < w.evN; n++) {
      const code = w.ev[n * EVENT_SIZE]!;
      const value = w.ev[n * EVENT_SIZE + 2]!;
      const isAbove = w.ev[n * EVENT_SIZE + 4]! <= w.h[H.y]!;
      if (code === EV.phase && value === 2) {
        this.say('second', id, isAbove);
        this.tell(id);
      } else if (code === EV.phase && w.foe.phase[w.ev[n * EVENT_SIZE + 1]!] === 2) {
        // At the highest risk it begins with phase 2. That is no change to call out, but as new to you;
        // and the words from before give way, because nobody can read two things at once.
        this.shown.set(null);
        this.tell(id);
      } else if (code === EV.defeat && isBoss(value)) {
        this.say('defeated', id, isAbove);
        this.hinted.set(null);
      } else if (code === EV.down) {
        this.shown.set(null);
        this.hinted.set(null);
      }
    }
    // Nothing large may lie over the room while the boss attacks.
    if (this.shown() && this.shown()!.kind !== 'defeated' && isAttacking(w)) this.shown.set(null);
  }

  private tell(id: BossId): void {
    this.hinted.set(id);
    this.hintLeft = HINT_TICKS;
  }

  private say(kind: BossCall['kind'], id: BossId, isAbove: boolean): void {
    this.shown.set({ kind, id, side: isAbove ? 'below' : 'above' });
    this.left = CALL_TICKS;
  }
}

function isAttacking(w: World): boolean {
  const i = bossOf(w);
  return i >= 0 && w.foe.state[i]! >= FOE_STATE.warning;
}
