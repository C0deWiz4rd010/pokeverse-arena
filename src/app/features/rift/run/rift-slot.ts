/**
 * One of the two places in which a run is kept, as the page sees it: the free run and the Daily Run lie
 * side by side, and everything in here is the same for both. What a run leaves behind, and what it is
 * paid, is up to `rift.service.ts`.
 */
import { computed, signal, type Signal } from '@angular/core';
import type { RunCourse } from '../../../core/modes/run-course';
import type { RiftMeta } from '../../../game/rift/meta';
import type { RiftAction, RiftState } from '../../../game/rift/types';
import type { Session } from '../../../game/run/session';

export class RiftSlot {
  /** Seed of the run that the browser refused to record. Known only after a try. */
  readonly refused = signal<string | null>(null);
  /** The browser refused the last save, so a reload would bring back an older state of the run. */
  private readonly late = signal(false);
  readonly isBehind = this.late.asReadonly();
  /** Seed of the run whose result was read. */
  private readonly read = signal<string | null>(null);

  constructor(
    readonly course: RunCourse<RiftState, RiftAction>,
    private readonly meta: Signal<RiftMeta>,
  ) {}

  /** The run that can go on. One that is recorded already is over, whatever the slot says. */
  readonly open = computed(() => {
    const run = this.course.run();
    if (!run || run.state.phase === 'end' || this.isSettled(run.seed)) return null;
    return run;
  });
  /** The run that is over and whose result nobody has put away yet. */
  readonly over = computed(() => {
    const run = this.course.run();
    return run?.state.phase === 'end' && run.seed !== this.read() ? run : null;
  });
  /** The run is over, but the browser refused to save what it leaves behind. */
  readonly isUnsaved = computed(() => {
    const seed = this.course.run()?.seed;
    return seed !== undefined && this.refused() === seed && !this.isSettled(seed);
  });

  /** A new run has just been saved here. */
  begun(): void {
    this.late.set(false);
  }

  /** Its result was read; it is shown no more, also while the slot still has it. */
  putAway(seed: string): void {
    this.read.set(seed);
  }

  /**
   * Goes on with the run of the slot as it is now; false when it is gone. In a room this counts a
   * restart, and that is saved before the room begins. In the Daily Run the restart can be the end, so
   * there also false when it is not at `agreed` any more.
   */
  async resume(agreed?: Session<RiftState> | null): Promise<boolean> {
    await this.course.resume();
    const run = this.open();
    if (!run) return false;
    if (agreed !== undefined && !(run.seed === agreed?.seed && run.state.rev === agreed.state.rev))
      return false;
    await this.course.dispatch({ t: 'resume' });
    this.compare();
    return true;
  }

  /** The state after the action, saved before anybody sees it; null when `state` is an old one. */
  act(state: RiftState, action: RiftAction): RiftState | null {
    // Another tab has moved on, and what is on screen is old.
    if (this.course.state() !== state) return null;
    const heard = this.course.notice()?.n;
    void this.course.dispatch(action);
    this.compare();
    const notice = this.course.notice();
    return notice?.kind === 'synced' && notice.n !== heard ? null : this.course.state();
  }

  /** Whether no finished run is left whose shards are not counted, on screen or in the slot. */
  async isRecorded(): Promise<boolean> {
    // The end may be known only on screen, when its last save was refused.
    if (!(await this.isCounted())) return false;
    this.course.refresh();
    return this.isCounted();
  }

  private async isCounted(): Promise<boolean> {
    const run = this.course.run();
    if (run?.state.phase !== 'end') return true;
    await this.course.settleStored();
    return this.isSettled(run.seed);
  }

  /** Looks whether the slot has what is on screen. */
  private compare(): void {
    const [own, stored] = [this.course.run(), this.course.stored()];
    this.late.set(own?.seed !== stored?.seed || own?.state.rev !== stored?.state.rev);
  }

  private isSettled(seed: string): boolean {
    return this.meta().settled.includes(seed);
  }
}
