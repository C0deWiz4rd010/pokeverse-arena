/**
 * The runs of the Rift Hunter page: their rules for the shared course of a run, and what a run leaves
 * behind (docs/rift-contract.md, sections 8 and 12). Provided by the page.
 *
 * The free run is kept in the slot `run`, the Daily Run in `dayrun`, so that one never takes the place of
 * the other. Each has a course of its own, and `run/rift-slot.ts` is what both have in common. One of them
 * is on screen: `over`, `play`, `notice` and all else without a word of its own are about that one.
 *
 * The slot holds how a room was entered, never how a fight stands. Even an action in the middle of a
 * room (`assist`, when the tempo changes) touches nothing but the help, so it is saved like any other:
 * a reload begins the same room with the same foes and HP, and still knows which help was used.
 */
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { underLock } from '../../core/modes/lock';
import { ModesStore } from '../../core/modes/modes.store';
import {
  createRunCourse,
  type CourseNotice,
  type CourseRules,
  type Payout,
} from '../../core/modes/run-course';
import { dailyKey } from '../../game/daily/day-key';
import { bankRun, noteSeen } from '../../game/rift/bank';
import {
  DAILY_COINS,
  dailyCoins,
  dailyHero,
  dailyRun,
  dailySeed,
  dailyStateOf,
  fitToDay,
  nextStart,
  parseDayRun,
  roomsCleared,
  type NextStart,
  type RiftDailyState,
} from '../../game/rift/daily';
import {
  EMPTY_RIFT_META,
  SEED_MOST,
  asRiftMeta,
  isDailySeed,
  type RiftMeta,
} from '../../game/rift/meta';
import { fitToSeed, parseRun } from '../../game/rift/parse-run';
import { reduceRun } from '../../game/rift/run';
import type { RiftAction, RiftState, RiskLevel } from '../../game/rift/types';
import { dailyRunStreak, type DailyRunRecord } from '../../game/run/daily-run';
import { startSession, type Session } from '../../game/run/session';
import { RiftRun, freshState, randomSeed } from './run/rift-run';
import { RiftSlot } from './run/rift-slot';

type Run = Session<RiftState>;

/**
 * Why a run did not start: another tab has moved on or a new day has begun, so look again; the browser
 * refuses to save, and the run that is there would be lost; the one scored run of today is over; or the
 * picture of its room cannot be fetched, and nothing was used up.
 */
export type StartTrouble = 'elsewhere' | 'unsaved' | 'done' | 'picture';

/** Where the Daily Run stands. */
export interface RiftDaily {
  readonly state: RiftDailyState;
  /** The Pokémon of today, the same for everybody. */
  readonly hero: number;
  /** The one that can go on, also one of an earlier day; see {@link isOld}. */
  readonly run: Run | null;
  /** The open run is of an earlier day. It can be finished until today's takes its place. */
  readonly isOld: boolean;
  /** What going on with it does, when it stands in a room that has to begin anew. */
  readonly next: NextStart;
  /** Rooms cleared today, once it is done. */
  readonly rooms: number;
  /** The most rooms on any day. */
  readonly best: number;
  /** Days in a row. */
  readonly streak: number;
}

/** What the player was shown when they agreed to begin or to go on; see {@link RiftService.agreed}. */
export interface RiftAgreed {
  readonly day: string;
  readonly run: Run | null;
}

const LOCK = 'pv-rift-settle';

/** The diary is only needed when a run is over, so it comes while the first room is played. */
const loadDiary = () => import('../../core/progress/record');
/** Once ever, for a win in a free run or a daily one. */
const FIRST_WIN = { id: 'rift:first-win', coins: 100 } as const;

/** What is the same for both courses. */
const RULES = {
  mode: 'rift',
  v: 1,
  settleLock: LOCK,
  // Also in the slot of the Daily Run a finished run stays until its result was read.
  free: true,
  ready: () => true,
  reduce: (state, action, _, seed) => reduceRun(state, action, seed),
  isOver: (state) => state.phase === 'end',
} satisfies Partial<CourseRules<RiftState, RiftAction>>;

@Injectable()
export class RiftService {
  private readonly store = inject(ModesStore);

  private readonly progress = signal<RiftMeta>(this.readMeta());
  readonly meta = this.progress.asReadonly();
  private readonly days = signal<DailyRunRecord>(this.store.daily('rift'));

  private readonly free = new RiftSlot(
    createRunCourse<RiftState, RiftAction>({
      ...RULES,
      parse: parseRun,
      fit: (state, seed, day) => {
        // A run of a day belongs into the other slot; here it could be played again and again.
        if (seed.length > SEED_MOST || day !== undefined) return null;
        // The slot is that of the free runs, whatever a damaged save says.
        return fitToSeed(state.daily ? { ...state, daily: false } : state, seed);
      },
      settle: (run) => {
        this.finish(run);
        // The first win is paid apart: a free run has no day, and it keeps no slot for coins.
        this.payFirstWin();
        return null;
      },
      seal: (run) => this.record(run),
      moved: (_, run) => this.note(run),
      reread: () => this.reread(),
    }),
    this.meta,
  );

  private readonly day = new RiftSlot(
    createRunCourse<RiftState, RiftAction>({
      ...RULES,
      slot: 'dayrun',
      parse: parseDayRun,
      fit: fitToDay,
      settle: (run) => this.settleDay(run),
      seal: (run) => this.sealDay(run),
      result: roomsCleared,
      moved: (_, run) => this.note(run),
      reread: () => this.reread(),
    }),
    this.meta,
  );

  private readonly shown = signal<RiftSlot>(this.free);
  /** What was said about a run before it came on screen is no news about it. */
  private readonly heard = signal<CourseNotice | null>(null);
  /** Another tab has moved on, or the browser refused to save. */
  readonly notice = computed(() => {
    const notice = this.shown().course.notice();
    return notice === this.heard() ? null : notice;
  });
  /** The browser refused the last save, so a reload would bring back an older state of the run. */
  readonly isBehind = computed(() => this.shown().isBehind());
  /** The run on screen is the Daily Run. */
  readonly isDaily = computed(() => this.shown() === this.day);

  /** The free run that can go on. One that is recorded already is over, whatever the slot says. */
  readonly open = this.free.open;
  /** The run that is over and whose result nobody has put away yet. */
  readonly over = computed(() => this.shown().over());
  /** A run in memory only. */
  readonly isTrial = computed(() => !this.isDaily() && this.free.course.practice() !== null);
  /** The run is over, but the browser refused to save what it leaves behind. */
  readonly isUnsaved = computed(() => this.shown().isUnsaved());

  private readonly bonus = signal<Payout | null>(null);
  /** What came of the first win since the page was opened or this run was started. */
  readonly firstWin = this.bonus.asReadonly();
  private readonly unlocked = signal<RiskLevel | null>(null);
  /** The level of risk that the run on screen has opened; null after a reload, when it is no news. */
  readonly opened = this.unlocked.asReadonly();
  /** Coins of the Daily Run on screen; null for a free run and after a reload. */
  readonly payout = computed(() => (this.isDaily() ? this.day.course.payout() : null));

  /** Where the one scored run of today stands. */
  readonly daily = computed<RiftDaily>(() => {
    const today = this.day.course.today();
    const record = this.days();
    const run = this.day.open();
    const isDone = this.meta().settled.includes(dailySeed(today));
    return {
      state: isDone ? 'done' : dailyStateOf(record, run?.day, today),
      hero: dailyHero(today),
      run,
      isOld: run !== null && run.day !== today,
      next: run ? nextStart(run.state) : 'free',
      rooms: record.key === today ? record.result : 0,
      best: record.best,
      streak: dailyRunStreak(record, today),
    };
  });
  /** The most coins that a Daily Run can still bring under the limit of all modes. */
  readonly coinsLeft = computed(() => {
    // The ledger is not cached: these say when to read it again.
    this.store.coins();
    this.day.course.today();
    return Math.min(DAILY_COINS.most, this.store.coinsLeft());
  });

  constructor() {
    // What a tab that died did not do any more.
    const old = this.day.course.stored();
    if (old) this.mend(old);
    void this.free.course.settleStored();
    void this.day.course.settleStored();
    void this.finishSeal();
    void this.askForCoins();
    const onReturn = (): void => {
      if (document.hidden) return;
      for (const slot of [this.free, this.day]) {
        slot.course.refresh();
        // The browser may have room again.
        if (slot.isUnsaved()) void slot.course.settleStored();
      }
      void this.finishSeal();
      void this.askForCoins();
    };
    document.addEventListener('visibilitychange', onReturn);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onReturn));
  }

  /* ------------------------------------------------------------ the free run */

  /**
   * A new free run; null = started. Ask the player first while {@link open} has one: it ends, and its
   * shards are kept. A level of `risk` that is not open yet comes down to the highest that is.
   */
  async start(species: number, risk: RiskLevel = 0): Promise<StartTrouble | null> {
    const { free } = this;
    const asked = free.open();
    this.leaveTrial();
    if (!(await free.isRecorded())) return 'unsaved';
    if (free.open() !== asked) return 'elsewhere';
    const seed = randomSeed();
    const { camp, risk: most } = this.readMeta();
    const result = await free.course.startFree(
      startSession('rift', seed, () => freshState(species, camp, risk > most ? most : risk)),
    );
    if (result !== 'started') return free.open() === asked ? 'unsaved' : 'elsewhere';
    this.show(free);
    free.begun();
    this.forgetNews();
    await underLock(LOCK, () => {
      if (this.readMeta().last !== species) this.change((meta) => ({ ...meta, last: species }));
    });
    return null;
  }

  /**
   * Goes on with the free run as it is now; false when it is gone. In a room this counts a restart, and
   * that is saved before the room begins.
   */
  resume(): Promise<boolean> {
    this.show(this.free);
    return this.free.resume();
  }

  /**
   * A run in memory only: never saved, never counted. What the slot holds stays as it is. One with a
   * `seed` gets nothing from the camp, so that it is the same run for everybody. The seed of a Daily Run
   * gives other rooms here: there is one try a day, and nobody can practise for it.
   */
  startTrial(species: number, seed?: string, risk: RiskLevel = 0): void {
    const camp = seed ? undefined : this.readMeta().camp;
    const own = seed && isDailySeed(seed) ? `trial ${seed}` : seed;
    this.show(this.free);
    this.free.course.startPractice(
      startSession('rift', own ?? randomSeed(), () => freshState(species, camp, risk)),
    );
  }

  leaveTrial(): void {
    this.free.course.leavePractice();
  }

  /* ----------------------------------------------------------- the Daily Run */

  /** For a page that stays open over midnight, when another Pokémon has its day. */
  lookAtDay(): void {
    if (dailyKey() !== this.day.course.today()) this.day.course.refresh();
  }

  /**
   * The day and the open run as the page shows them now. Take it when the button is pressed: until the
   * picture is there, midnight can pass and another tab can play on.
   */
  agreed(): RiftAgreed {
    return { day: this.day.course.today(), run: this.day.open() };
  }

  /**
   * Today's one scored run; null = started. Ask the player first while {@link RiftDaily.isOld}: the older
   * run ends, its shards are kept and it brings no coins. The day is booked before the run begins, so
   * there is no second try, and only when `agreed` still holds.
   */
  async startDaily(agreed = this.agreed()): Promise<StartTrouble | null> {
    const { day } = this;
    const { day: shown, run: asked } = agreed;
    this.leaveTrial();
    if (!(await day.isRecorded())) return 'unsaved';
    if (day.open() !== asked) return 'elsewhere';
    // The record of the day can be lost while what the run has left is still there.
    if (this.readMeta().settled.includes(dailySeed(dailyKey()))) return 'done';
    let built: Run | null = null;
    const result = await day.course.startDaily((today) => {
      // Midnight has passed, and today another Pokémon plays than the one you were shown.
      if (today !== shown) return Promise.resolve(null);
      built = startSession('rift', dailySeed(today), () => dailyRun(today), { day: today });
      return Promise.resolve(built);
    });
    this.readDays();
    if (result === 'offline') return 'elsewhere';
    if (result === 'blocked') {
      if (this.daily().state === 'done') return 'done';
      // An empty slot is no news from another tab: the older run is closed before the new one is saved.
      return day.open() === asked || !day.course.stored() ? 'unsaved' : 'elsewhere';
    }
    this.show(day);
    day.begun();
    this.forgetNews();
    // Another tab has begun it. Going on with it is a restart, or two tabs would play every room twice.
    if (day.course.run() !== built) return (await day.resume()) ? null : 'elsewhere';
    return null;
  }

  /**
   * Goes on with the Daily Run, also with one of an earlier day; false when it is gone, or no longer the
   * one of `agreed`, because then it would cost something else than the player was told. In a room the
   * restart counts as {@link RiftDaily.next} says, and with 'defeat' the run is over after it.
   */
  async resumeDaily({ run }: RiftAgreed = this.agreed()): Promise<boolean> {
    this.leaveTrial();
    this.show(this.day);
    await this.finishSeal();
    return this.day.resume(run);
  }

  /* ------------------------------------------------------ the run on screen */

  /** What is played now, or was at last; every action on it is saved before anybody sees it. */
  play(): RiftRun | null {
    const slot = this.shown();
    const run = slot.course.practice() ?? slot.course.run();
    if (!run) return null;
    loadDiary().catch(() => undefined);
    return new RiftRun(run.seed, run.state, (state, action) => slot.act(state, action));
  }

  /**
   * Puts a result on screen that nobody has read yet, for example because the page was loaded anew.
   * False when there is none.
   */
  showUnread(): boolean {
    const slot = [this.shown(), this.free, this.day].find((one) => one.over());
    if (slot) this.show(slot);
    return !!slot;
  }

  /** For a run whose end the browser refused to record. */
  settleAgain(): Promise<void> {
    return this.shown().course.settleStored();
  }

  /**
   * The result was read, so the slot can be emptied: the last step of settling. A run that is not
   * recorded yet keeps its slot, the only place that still has its shards.
   */
  async putAway(): Promise<void> {
    const slot = this.shown();
    const over = slot.over();
    if (!over) return;
    slot.putAway(over.seed);
    this.forgetNews();
    await underLock(LOCK, () => {
      const isDone = this.readMeta().settled.includes(over.seed);
      if (!isDone || slot.course.stored()?.seed !== over.seed) return;
      this.store.clearRun('rift', slot === this.day ? 'dayrun' : 'run');
    });
  }

  /** What came of the last run is no news for the next one. */
  private forgetNews(): void {
    this.bonus.set(null);
    this.unlocked.set(null);
  }

  private show(slot: RiftSlot): void {
    if (this.shown() === slot) return;
    this.heard.set(slot.course.notice());
    this.shown.set(slot);
  }

  /* ------------------------------------------------------- what a run leaves */

  /**
   * Spends shards by the rules of `deal`, which gets what you own now and returns what you own then, or
   * why not. Price and purchase are one write, so there is never one without the other. The runs that are
   * open do not change by it. What is for sale is only known to the camp (`camp/purchase.ts`).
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

  /**
   * The coins of the day come first, because what the limit keeps back of them is gone, while the rest
   * of the first win is paid on another day.
   */
  private settleDay(run: Run): Payout | null {
    this.mend(run);
    const { seed, day, state } = run;
    const isPaid = this.readMeta().settled.includes(seed);
    const payout = isPaid
      ? null
      : this.store.payDaily('rift', day!, roomsCleared(state, seed), dailyCoins(state));
    this.readDays();
    // What the browser refused to save is tried again, so the run must not count as recorded.
    if (payout?.unsaved) {
      this.day.refused.set(seed);
      return payout;
    }
    this.finish(run);
    this.payFirstWin();
    return payout;
  }

  /** An open Daily Run gives way: its rooms stay as the result of its day, and it earns no coins. */
  private sealDay(run: Run): boolean {
    this.mend(run);
    const rooms = roomsCleared(run.state, run.seed);
    const isSealed = this.store.sealDaily('rift', run.day, rooms, () => this.record(run));
    this.readDays();
    return isSealed;
  }

  /**
   * A tab can die after the day of an older run is closed and before the rest of {@link sealDay}. That run
   * can bring no coins any more, so nobody is offered to go on with it: what it has left is counted now.
   */
  private finishSeal(): Promise<void> {
    return underLock(LOCK, () => {
      const run = this.day.course.stored();
      if (!run?.day || run.state.phase === 'end') return;
      if (!this.store.isDayOver('rift', run.day) || !this.record(run)) return;
      this.store.clearRun('rift', 'dayrun');
      this.day.course.refresh();
    });
  }

  /**
   * Without the record of its day a run would earn nothing, and the day could be started twice. So
   * a day whose record is gone is booked again, and closed if its run is recorded (and paid) already.
   */
  private mend({ seed, day, state }: Run): void {
    if (!day) return;
    this.store.rebookDaily('rift', day);
    const { key, finished } = this.store.daily('rift');
    if (key === day && !finished && this.readMeta().settled.includes(seed)) {
      this.store.finishDaily('rift', roomsCleared(state, seed), day);
    }
    this.readDays();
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
    if (this.readMeta().settled.includes(seed)) this.progress.set(this.readMeta());
    else {
      const { risk } = this.readMeta();
      this.change((meta) => bankRun(meta, seed, state));
      if (this.meta().risk > risk) this.unlocked.set(this.meta().risk);
    }
    const isDone = this.meta().settled.includes(seed);
    (state.daily ? this.day : this.free).refused.set(isDone ? null : seed);
    return isDone;
  }

  private change(change: (meta: RiftMeta) => RiftMeta): void {
    this.store.updateMeta('rift', EMPTY_RIFT_META, asRiftMeta, change);
    // Read again, because only that tells whether it was saved.
    this.progress.set(this.readMeta());
  }

  private reread(): void {
    this.progress.set(this.readMeta());
    this.readDays();
  }

  private readMeta(): RiftMeta {
    return this.store.meta('rift', EMPTY_RIFT_META, asRiftMeta);
  }

  private readDays(): void {
    this.days.set(this.store.daily('rift'));
  }
}
