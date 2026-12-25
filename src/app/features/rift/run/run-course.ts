/** The fights of a run: which room comes, who is in it, and how it ended. */
import { TICK_RATE } from '../../../game/rift/fixed';
import { speciesIn } from '../../../game/rift/foes';
import { heroSpec, roomOf } from '../../../game/rift/run';
import { roomSpec, zoneOf } from '../../../game/rift/rooms';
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
    return [...new Set([this.run.state().species, ...speciesIn(this.zone)])];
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
    return createWorld(withFoes(roomOf(state, run.seed), run.seed), heroSpec(state), run.seed);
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

/** Until D-6b no boss fights, and an empty room never ends. An elite room stands in for it. */
function withFoes(room: RoomSpec, seed: string): RoomSpec {
  return room.waves.length > 0 ? room : roomSpec({ ...room, kind: 'elite' }, seed);
}
