/** The fights of a run: which room comes, who is in it, and how it ended. */
import { BOSSES } from '../../../game/rift/data/kits';
import { TICK_RATE } from '../../../game/rift/fixed';
import { speciesIn } from '../../../game/rift/foes';
import { heroSpec, roomOf } from '../../../game/rift/run';
import { zoneOf } from '../../../game/rift/rooms';
import type { RoomSpec } from '../../../game/rift/types';
import { H, createWorld, outcome, type World } from '../../../game/rift/world';
import type { Course } from '../course';
import type { RiftRun } from './rift-run';

/** So long the sign over a cleared room can be seen, or how you go down, before it goes on. */
export const LOOK_BACK = 1.2 * TICK_RATE;

export class RunCourse implements Course {
  private left = LOOK_BACK;

  constructor(readonly run: RiftRun) {}

  get zone(): RoomSpec['zone'] {
    const { room, phase } = this.run.state();
    // After a boss the cards still belong to the old zone, but what comes next does not.
    return zoneOf(phase === 'room' ? room : room + 1);
  }

  get species(): number[] {
    const { zone } = this;
    // The boss from the first room on, or its picture would be missing when it comes.
    return [...new Set([this.run.state().species, ...speciesIn(zone), BOSSES[zone]!.species])];
  }

  get kit() {
    return heroSpec(this.run.state());
  }

  get resting(): boolean {
    return this.run.state().phase !== 'room';
  }

  next(): World {
    const { run } = this;
    const state = run.state();
    this.left = LOOK_BACK;
    return createWorld(roomOf(state, run.seed), heroSpec(state), run.seed);
  }

  ticked(w: World): void {
    if (outcome(w) !== 'running') this.left--;
  }

  get over(): boolean {
    return this.left <= 0;
  }

  leave(w: World): void {
    const { h } = w;
    const ticks = h[H.tick]!;
    const kills = h[H.kills]!;
    if (outcome(w) === 'down') this.run.act({ t: 'down', ticks, kills });
    else {
      const revived = h[H.revived] !== 0;
      this.run.act({ t: 'cleared', hp: h[H.hp]!, revived, ticks, kills });
    }
  }
}
