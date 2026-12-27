/** The fights of a run: which room comes, who is in it, and how it ended. */
import { BOSSES } from '../../../game/rift/data/kits';
import { TICK_RATE } from '../../../game/rift/fixed';
import { speciesIn } from '../../../game/rift/foes';
import { NO_HELP } from '../../../game/rift/help';
import { heroSpec, roomOf } from '../../../game/rift/run';
import { zoneOf } from '../../../game/rift/rooms';
import type { Assist, RoomSpec } from '../../../game/rift/types';
import { H, createWorld, outcome, type World } from '../../../game/rift/world';
import type { Course } from '../course';
import type { RiftRun } from './rift-run';

/**
 * So long the sign over a cleared room can be seen, or how you go down, before it goes on. Only the
 * page waits: the run has it in the very tick, or whoever leaves in this moment would lose the room.
 */
export const LOOK_BACK = 1.2 * TICK_RATE;

export class RunCourse implements Course {
  private left = LOOK_BACK;

  /** `help`: what the player has switched on just now. */
  constructor(
    readonly run: RiftRun,
    private readonly help: () => Assist = () => NO_HELP,
  ) {}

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
    // Now the help counts for warnings and damage. The tempo can still change in the countdown, so
    // the run hears of it with the first slower tick and never remembers help that nobody used.
    const { tempo } = run.state().assist;
    run.act({ t: 'assist', assist: { ...this.help(), tempo } });
    const state = run.state();
    this.left = LOOK_BACK;
    return createWorld(roomOf(state, run.seed), heroSpec(state), run.seed);
  }

  ticked(w: World): void {
    // Over and reported already.
    if (this.left < LOOK_BACK) {
      this.left--;
      return;
    }
    const { tempo } = this.help();
    const { assist } = this.run.state();
    if (tempo !== assist.tempo) this.run.act({ t: 'assist', assist: { ...assist, tempo } });
    if (outcome(w) === 'running') return;
    this.report(w);
    this.left--;
  }

  get over(): boolean {
    return this.left <= 0;
  }

  /** How the fight has ended, with everything that happened in it. */
  private report(w: World): void {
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
