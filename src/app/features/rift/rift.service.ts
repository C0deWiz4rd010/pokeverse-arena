/**
 * The run of the Rift Hunter page: its rules for the shared course of a run, and what a run leaves
 * behind (docs/rift-contract.md, sections 8 and 12). Provided by the page.
 *
 * Only free runs, in the slot `run`. The Daily Run (D-10) has a slot and a payout of its own, so it
 * gets a second course beside this one and shares {@link RiftService.record}.
 *
 * The slot holds how a room was entered, never how a fight stands. Even an action in the middle of a
 * room (`assist`, when the tempo changes) touches nothing but the help, so it is saved like any other:
 * a reload begins the same room with the same foes and HP, and still knows which help was used.
 */
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { underLock } from '../../core/modes/lock';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type Payout } from '../../core/modes/run-course';
import { bankRun, noteSeen } from '../../game/rift/bank';
import { EMPTY_RIFT_META, SEED_MOST, asRiftMeta, type RiftMeta } from '../../game/rift/meta';
import { fitToSeed, parseRun } from '../../game/rift/parse-run';
import { reduceRun } from '../../game/rift/run';
import type { RiftAction, RiftState } from '../../game/rift/types';
import { startSession, type Session } from '../../game/run/session';
import { RiftRun, freshState, randomSeed } from './run/rift-run';

type Run = Session<RiftState>;

/**
 * Why a run did not start: another tab has moved on, so look again; or the browser refuses to save,
 * and the run that is there would be lost.
 */
export type StartTrouble = 'elsewhere' | 'unsaved';

const LOCK = 'pv-rift-settle';

/** The diary is only needed when a run is over, so it comes while the first room is played. */
const loadDiary = () => import('../../core/progress/record');
/** The only coins of a free run, once ever. */
const FIRST_WIN = { id: 'rift:first-win', coins: 100 } as const;

@Injectable()
export class RiftService {
  private readonly store = inject(ModesStore);

  private readonly course = createRunCourse<RiftState, RiftAction>({
    mode: 'rift',
    v: 1,
    settleLock: LOCK,
    free: true,
    parse: parseRun,
    fit: (state, seed) => {
      if (seed.length > SEED_MOST) return null;
      // The slot is that of the free runs, whatever a damaged save says.
      return fitToSeed(state.daily ? { ...state, daily: false } : state, seed);
    },
    ready: () => true,
    reduce: (state, action, _, seed) => reduceRun(state, action, seed),
    isOver: (state) => state.phase === 'end',
    settle: (run) => {
      this.finish(run);
      // The first win is paid apart: a free run has no day, and it keeps no slot for coins.
      this.payFirstWin();
      return null;
    },
    seal: (run) => this.record(run),
    moved: (_, run) => this.note(run),
    reread: () => this.progress.set(this.readMeta()),
  });

  /** Another tab has moved on, or the browser refused to save. */
  readonly notice = this.course.notice;

  private readonly progress = signal<RiftMeta>(this.readMeta());
  readonly meta = this.progress.asReadonly();
  /** Seed of the run that the browser refused to record. Known only after a try. */
  private readonly refused = signal<string | null>(null);
  /** The browser refused the last save, so a reload would bring back an older state of the run. */
  private readonly late = signal(false);
  readonly isBehind = this.late.asReadonly();
  private readonly bonus = signal<Payout | null>(null);
  /** What came of the first win since the page was opened or this run was started. */
  readonly firstWin = this.bonus.asReadonly();
  /** Seed of the run whose result was read. */
  private readonly read = signal<string | null>(null);

  /** The run that can go on. One that is recorded already is over, whatever the slot says. */
  readonly open = computed(() => {
    const run = this.course.run();
    if (!run || run.state.phase === 'end' || this.meta().settled.includes(run.seed)) return null;
    return run;
  });
  /** The run that is over and whose result nobody has put away yet. */
  readonly over = computed(() => {
    const run = this.course.run();
    return run?.state.phase === 'end' && run.seed !== this.read() ? run : null;
  });
  /** A run in memory only. */
  readonly isTrial = computed(() => this.course.practice() !== null);
  /** The run is over, but the browser refused to save what it leaves behind. */
  readonly isUnsaved = computed(() => {
    const seed = this.course.run()?.seed;
    return seed !== undefined && this.refused() === seed && !this.meta().settled.includes(seed);
  });

  constructor() {
    // What a tab that died did not do any more.
    void this.course.settleStored();
    void this.askForCoins();
    const onReturn = (): void => {
      if (document.hidden) return;
      this.course.refresh();
      // The browser may have room again.
      if (this.isUnsaved()) void this.settleAgain();
      void this.askForCoins();
    };
    document.addEventListener('visibilitychange', onReturn);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onReturn));
  }

  /**
   * A new free run; null = started. Ask the player first while {@link open} has one: it ends, and its
   * shards are kept.
   */
  async start(species: number): Promise<StartTrouble | null> {
    const asked = this.open();
    this.course.leavePractice();
    if (!(await this.isRecorded())) return 'unsaved';
    if (this.open() !== asked) return 'elsewhere';
    const seed = randomSeed();
    const result = await this.course.startFree(
      startSession('rift', seed, () => freshState(species, this.readMeta().camp)),
    );
    if (result !== 'started') return this.open() === asked ? 'unsaved' : 'elsewhere';
    this.late.set(false);
    this.bonus.set(null);
    await underLock(LOCK, () => {
      if (this.readMeta().last !== species) this.change((meta) => ({ ...meta, last: species }));
    });
    return null;
  }

  /**
   * A run in memory only: never saved, never counted. What the slot holds stays as it is. One with a
   * `seed` gets nothing from the camp, so that it is the same run for everybody.
   */
  startTrial(species: number, seed?: string): void {
    const camp = seed ? undefined : this.readMeta().camp;
    this.course.startPractice(
      startSession('rift', seed ?? randomSeed(), () => freshState(species, camp)),
    );
  }

  leaveTrial(): void {
    this.course.leavePractice();
  }

  /**
   * Goes on with the run of the slot as it is now; false when it is gone. In a room this counts a
   * restart, and that is saved before the room begins.
   */
  async resume(): Promise<boolean> {
    await this.course.resume();
    if (!this.open()) return false;
    await this.course.dispatch({ t: 'resume' });
    this.compare();
    return true;
  }

  /** What is played now, or was at last; every action on it is saved before anybody sees it. */
  play(): RiftRun | null {
    const run = this.course.practice() ?? this.course.run();
    if (!run) return null;
    loadDiary().catch(() => undefined);
    return new RiftRun(run.seed, run.state, (state, action) => this.act(state, action));
  }

  private act(state: RiftState, action: RiftAction): RiftState | null {
    // Another tab has moved on, and what is on screen is old.
    if (this.course.state() !== state) return null;
    const heard = this.notice()?.n;
    void this.course.dispatch(action);
    this.compare();
    const notice = this.notice();
    return notice?.kind === 'synced' && notice.n !== heard ? null : this.course.state();
  }

  /** Looks whether the slot has what is on screen. */
  private compare(): void {
    const [own, stored] = [this.course.run(), this.course.stored()];
    this.late.set(own?.seed !== stored?.seed || own?.state.rev !== stored?.state.rev);
  }

  /** For a run whose end the browser refused to record. */
  settleAgain(): Promise<void> {
    return this.course.settleStored();
  }

  /**
   * The result was read, so the slot can be emptied: the last step of settling. A run that is not
   * recorded yet keeps its slot, the only place that still has its shards.
   */
  async putAway(): Promise<void> {
    const over = this.over();
    if (!over) return;
    this.read.set(over.seed);
    this.bonus.set(null);
    await underLock(LOCK, () => {
      const isDone = this.readMeta().settled.includes(over.seed);
      if (isDone && this.course.stored()?.seed === over.seed) this.store.clearRun('rift');
    });
  }

  /**
   * Spends shards by the rules of `deal`, which gets what you own now and returns what you own then, or
   * why not. Price and purchase are one write, so there is never one without the other. The run that is
   * open does not change by it. What is for sale is only known to the camp (`camp/purchase.ts`).
   */
  async spend<No extends string>(
    deal: (meta: RiftMeta) => RiftMeta | No,
  ): Promise<No | 'done' | 'unsaved'> {
    let result: No | 'done' | 'unsaved' = 'unsaved';
    await underLock(LOCK, () => {
      // Another tab may have spent the shards while you were asked.
      const next = deal(this.readMeta());
      if (typeof next === 'string') {
        result = next;
        this.progress.set(this.readMeta());
        return;
      }
      this.change(() => next);
      if (this.meta().shards === next.shards) result = 'done';
    });
    return result;
  }

  /** Whether no finished run is left whose shards are not counted, on screen or in the slot. */
  private async isRecorded(): Promise<boolean> {
    // The end may be known only on screen, when its last save was refused.
    if (!(await this.isCounted())) return false;
    this.course.refresh();
    return this.isCounted();
  }

  private async isCounted(): Promise<boolean> {
    const run = this.course.run();
    if (run?.state.phase !== 'end') return true;
    await this.course.settleStored();
    return this.readMeta().settled.includes(run.seed);
  }

  /**
   * Cards and foes for the collector's book, as soon as they were there. Under the lock like every
   * other write, or it could take back what another tab buys in this moment.
   */
  private note({ seed, state }: Run): void {
    void underLock(LOCK, () => {
      const meta = this.readMeta();
      if (noteSeen(meta, seed, state) !== meta) this.change((old) => noteSeen(old, seed, state));
    });
  }

  /** A run that came to its end by itself is something you have done today; one you ended is not. */
  private finish(run: Run): void {
    const { won, hp } = run.state;
    const isNew = !this.readMeta().settled.includes(run.seed);
    if (isNew && (won || hp === 0)) {
      loadDiary().then(
        ({ recordProgress }) => recordProgress({ kind: 'activity', what: 'rift' }),
        // Offline and never fetched: the run itself counts, only this line of the day is missing.
        () => undefined,
      );
    }
    this.record(run);
  }

  /** The shared limit of the day can hold the coins back, so every visit asks for what is missing. */
  private askForCoins(): Promise<void> {
    return underLock(LOCK, () => this.payFirstWin());
  }

  private payFirstWin(): void {
    if (this.readMeta().wins === 0) return;
    const now = this.store.payMilestone(FIRST_WIN.id, FIRST_WIN.coins);
    this.bonus.update((before) => {
      // Paid in full, here or in another tab: what is on screen stays, but nothing is missing now.
      if (!now) return before?.granted ? { ...before, due: before.granted } : null;
      return before ? { ...now, due: before.due, granted: before.granted + now.granted } : now;
    });
  }

  /**
   * What a run leaves behind, in one write together with the mark that ends all further tries. False
   * when the browser refused to save it: then the run must stay in its slot.
   */
  private record({ seed, state }: Run): boolean {
    if (!this.readMeta().settled.includes(seed)) {
      this.change((meta) => bankRun(meta, seed, state));
    }
    const isDone = this.meta().settled.includes(seed);
    this.refused.set(isDone ? null : seed);
    return isDone;
  }

  private change(change: (meta: RiftMeta) => RiftMeta): void {
    this.store.updateMeta('rift', EMPTY_RIFT_META, asRiftMeta, change);
    // Read again, because only that tells whether it was saved.
    this.progress.set(this.readMeta());
  }

  private readMeta(): RiftMeta {
    return this.store.meta('rift', EMPTY_RIFT_META, asRiftMeta);
  }
}
