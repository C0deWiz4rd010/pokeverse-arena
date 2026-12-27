/**
 * The course of a run, the same for every E mode: booking the one scored attempt of a day, saving
 * after every action, settling a finished run once, free runs, practice runs in memory, and other
 * tabs. The mode brings its rules as {@link CourseRules}; its page asks the player before a run is
 * replaced. Only lazy mode pages use this, which keeps it out of the startup bundle.
 */
import { DestroyRef, computed, inject, signal, type Signal } from '@angular/core';
import { dailyKey } from '../../game/daily/day-key';
import type { ModeId } from '../../game/modes/mode-ids';
import { step, type Session } from '../../game/run/session';
import type { SeededRng } from '../utils/rng';
import { underLock } from './lock';
import { ModesStore, type RunSlot } from './modes.store';
import type { Payout } from './payout';

export type { Payout } from './payout';

/**
 * 'offline' = data is missing: nothing was booked or replaced. 'blocked' = not booked or not saved,
 * or another tab has moved on, so ask the player again.
 */
export type StartResult = 'started' | 'offline' | 'blocked';

export interface CourseNotice {
  /** Grows with every notice, so the same one can be announced again. */
  readonly n: number;
  /** 'synced' = another tab moved on; 'unsaved' = the browser refused to save. */
  readonly kind: 'synced' | 'unsaved';
}

/** What a mode adds to the course. `rev` grows with every accepted action. */
export interface CourseRules<S extends { readonly rev: number }, A> {
  readonly mode: ModeId;
  /** Version of the state shape. */
  readonly v: number;
  /**
   * Where the run is kept, `run` unless given. A mode whose Daily Run lies beside its free run has one
   * course for each, both with the same lock, because they write the same progress.
   */
  readonly slot?: RunSlot;
  /** Name of the lock under which a run is settled or sealed. */
  readonly settleLock: string;
  /** Whether the mode saves free runs; without them a stored run without a day is ignored. */
  readonly free: boolean;
  /** The state from the save, or null when it cannot be resumed. */
  parse(raw: unknown): S | null;
  /**
   * What only the seed can tell about a parsed state: the state put right, or null as for parse. `day`
   * is that of a scored run.
   */
  fit?(state: S, seed: string, day?: string): S | null;
  /** False while data is missing: nothing is reduced or settled. */
  ready(): boolean;
  /** One action; the same object back = refused. */
  reduce(state: S, action: A, rng: SeededRng, seed: string): S;
  isOver(state: S): boolean;
  /**
   * Record a finished run and pay a daily one. Runs under the lock and may run again at any time,
   * so it checks first what is already recorded. Null = nothing paid now. An `unsaved` payout =
   * neither paid nor recorded, so the run keeps the slot until settling it again works.
   */
  settle(run: Session<S>): Payout | null;
  /**
   * Record an unfinished run that is replaced: never pays, never touches the run slot. Like
   * {@link settle} it may run again for the same run, and the run may be settled already (a tab
   * that died in between, a refused save). So it checks first what is recorded, and leaves the
   * same mark as settle, or a run resumed after its seal would count twice. False = it could not be
   * recorded now, so it must not be replaced; a mode that cannot tell returns nothing.
   */
  seal(run: Session<S>): boolean | void;
  /**
   * What an open run leaves as the result of its day when a free run replaces it, the same as in
   * {@link seal}. Needed by modes that have both kinds of runs.
   */
  result?(state: S, seed: string): number;
  /** Once per accepted action of the stored run, after saving (also when that was refused). */
  moved?(before: S, after: Session<S>): void;
  /** Read the meta progress again: another tab may have changed it. */
  reread?(): void;
}

/** Build the course of a mode; needs an injection context, whose end also ends its listening. */
export const createRunCourse = <S extends { readonly rev: number }, A>(
  rules: CourseRules<S, A>,
): RunCourse<S, A> => new RunCourse(rules, inject(ModesStore), inject(DestroyRef));

export class RunCourse<S extends { readonly rev: number }, A> {
  private readonly _today = signal(dailyKey());
  /** UTC day; moves on with {@link refresh} and with every start. */
  readonly today = this._today.asReadonly();

  private readonly _run = signal<Session<S> | null>(null);
  /** The run of the slot, whatever its day; no day = a free run. */
  readonly run = this._run.asReadonly();
  private readonly _practice = signal<Session<S> | null>(null);
  /** A run in memory only: never saved, never settled. */
  readonly practice = this._practice.asReadonly();
  /** The state on screen: the practice run, else the stored one. */
  readonly state: Signal<S | null> = computed(
    () => (this._practice() ?? this._run())?.state ?? null,
  );

  private readonly _payout = signal<Payout | null>(null);
  /** Coins of the run in the slot; never those of an older one that was replaced. */
  readonly payout: Signal<Payout | null> = computed(() => {
    const payout = this._payout();
    return payout?.day === this._run()?.day ? payout : null;
  });
  private readonly _notice = signal<CourseNotice | null>(null);
  readonly notice = this._notice.asReadonly();

  private starting = false;

  /** Use {@link createRunCourse}. */
  constructor(
    private readonly rules: CourseRules<S, A>,
    private readonly store: ModesStore,
    destroyRef: DestroyRef,
  ) {
    this._run.set(this.stored());
    store.subscribe(() => this.refresh(), destroyRef);
  }

  /** What the slot holds right now, which another tab may have changed since {@link run}. */
  stored(): Session<S> | null {
    const { mode, v, free, slot } = this.rules;
    const run = this.store.run(mode, v, (raw) => this.rules.parse(raw), slot);
    if (!run || !(free || run.day)) return null;
    const state = this.rules.fit ? this.rules.fit(run.state, run.seed, run.day) : run.state;
    return state && (state === run.state ? run : { ...run, state });
  }

  /** Read the saves again (another tab, a new day, coming back to the tab). */
  refresh(): void {
    this._today.set(dailyKey());
    this.rules.reread?.();
    const own = this._run();
    const stored = this.stored();
    if (own && !this.isPassed(own, stored)) return;
    this._run.set(stored);
    if (own && !this._practice()) this.say('synced');
  }

  /**
   * Start today's run, or adopt it when the slot already has it. `build` gets the day and returns
   * its session, or null when data is missing. An open older run is closed with what it has.
   */
  startDaily(build: (today: string) => Promise<Session<S> | null>): Promise<StartResult> {
    return this.once((asked) => this.book(build, asked));
  }

  /** Start a free run. An open run gives way only once the new one is saved. */
  startFree(session: Session<S>): Promise<StartResult> {
    return this.once(async (asked) => {
      this.enter();
      // A finished run that cannot be settled now would be lost.
      if (!this.rules.ready()) return 'offline';
      const done = await this.settleOld();
      if (this.owes()) return 'blocked';
      return this.locked(() => this.takeOver(asked, done, session));
    });
  }

  startPractice(session: Session<S>): void {
    this._practice.set(session);
  }

  leavePractice(): void {
    this._practice.set(null);
  }

  /** Continue the run of the slot, also an older one. False when there is none. */
  async resume(): Promise<boolean> {
    this.leavePractice();
    const stored = this.stored();
    this._run.set(stored);
    if (stored) await this.settle(stored);
    return stored !== null;
  }

  /** Apply one action to the run on screen; the stored run is saved and, once over, settled. */
  async dispatch(action: A): Promise<void> {
    if (!this.rules.ready()) return;
    const practice = this._practice();
    if (practice) {
      const next = this.apply(practice, action);
      if (next.state !== practice.state) this._practice.set(next);
      return;
    }
    const own = this._run();
    if (!own) return;
    const stored = this.stored();
    if (this.isPassed(own, stored)) {
      this._run.set(stored);
      this.rules.reread?.();
      this.say('synced');
      return;
    }
    const next = this.apply(own, action);
    if (next.state === own.state) return;
    this._run.set(next);
    if (!this.store.saveRun(next, this.rules.slot)) this.say('unsaved');
    this.rules.moved?.(own.state, next);
    await this.settle(next);
  }

  /** Settle the run on screen if it was left unsettled, e.g. once its data has loaded. */
  async settleStored(): Promise<void> {
    const run = this._run();
    if (run) await this.settle(run);
  }

  /**
   * One start at a time: a second press must not book or replace anything. `start` gets the run
   * the player was asked about. It has to be kept from the beginning: while a start waits, the
   * storage event of another tab already puts the newer run on screen.
   */
  private async once(
    start: (asked: Session<S> | null) => Promise<StartResult>,
  ): Promise<StartResult> {
    if (this.starting) return 'blocked';
    this.starting = true;
    try {
      return await start(this._run());
    } finally {
      this.starting = false;
    }
  }

  private enter(): string {
    this.leavePractice();
    const today = dailyKey();
    this._today.set(today);
    return today;
  }

  private async book(
    build: (today: string) => Promise<Session<S> | null>,
    asked: Session<S> | null,
  ): Promise<StartResult> {
    const { rules, store } = this;
    const today = this.enter();
    if (this.adopt(today)) return 'started';
    // Build before anything is consumed.
    const session = await build(today);
    if (!session || !rules.ready()) return 'offline';
    const done = await this.settleOld();
    if (this.owes()) return 'blocked';
    // Waiting can take a while: the day may be over, or another tab may have started its run.
    if (dailyKey() !== today) return this.book(build, asked);
    const early = await this.locked((): StartResult | null => {
      if (this.adopt(today)) return 'started';
      const old = this.stored();
      // Before booking, because only the booked day takes a result.
      if (old?.day && !rules.isOver(old.state)) return this.close(old, done) ? null : 'blocked';
      const free = this.unrecorded(done);
      return free && this.outdated(asked, free) ? 'blocked' : null;
    });
    if (early) return early;

    // A booked day without a run (closed between the two writes) is rebuilt, not booked again.
    const record = store.daily(rules.mode);
    const booked =
      (record.key === today && !record.finished) || (await store.beginDaily(rules.mode));
    // Midnight passed on the way to the lock: the new day is booked and needs its own run.
    if (booked && store.daily(rules.mode).key !== today) return this.book(build, asked);
    return this.locked(() => {
      // Another tab may have saved its run while we waited.
      if (this.adopt(today)) return 'started';
      return booked ? this.takeOver(asked, done, session) : 'blocked';
    });
  }

  /**
   * For everything that settles or seals a run, because that writes the progress of the mode, which
   * another tab may be writing right now. What it depends on is looked up inside, after the wait.
   */
  private locked<T>(work: () => T): Promise<T> {
    return underLock(this.rules.settleLock, work);
  }

  /** Put `session` into the slot, unless the player was asked about something older than what is there. */
  private takeOver(
    asked: Session<S> | null,
    done: string | null,
    session: Session<S>,
  ): StartResult {
    const open = this.unrecorded(done);
    if (open && this.outdated(asked, open)) return 'blocked';
    return this.replace(open, session);
  }

  /** Show the stored run if it is the one of `today`. */
  private adopt(today: string): boolean {
    const stored = this.stored();
    if (stored?.day !== today) return false;
    this._run.set(stored);
    void this.settle(stored);
    return true;
  }

  /**
   * Settle a finished run before a start replaces it, while its day still takes the result.
   * Returns its seed. The end may be known only on screen, when its last save was refused.
   */
  private async settleOld(): Promise<string | null> {
    const stored = this.stored();
    if (!stored) return null;
    const own = this._run();
    const old = own?.seed === stored.seed && this.rules.isOver(own.state) ? own : stored;
    if (!this.rules.isOver(old.state)) return null;
    await this.settle(old);
    return old.seed;
  }

  /** The finished run of the slot could not be paid, because the browser refused to save it. */
  private owes(): boolean {
    const payout = this._payout();
    return payout?.unsaved === true && payout.day === this.stored()?.day;
  }

  /** The run of the slot that a start may not simply overwrite: all but the one just settled. */
  private unrecorded(done: string | null): Session<S> | null {
    const stored = this.stored();
    return stored?.seed === done ? null : stored;
  }

  /** The player was `asked` about an older state than `open`: show it, so the page can ask again. */
  private outdated(asked: Session<S> | null, open: Session<S>): boolean {
    if (asked && !this.isPassed(asked, open)) return false;
    this.refresh();
    return true;
  }

  /**
   * Save the new run over the old one, and only then give up an open one. The slot is the only place
   * that has what the old one brought until it is sealed, so without that it comes back. A tab that
   * dies exactly between the two writes loses it; the other order would lose it to every refused
   * save, which happens far more often. Only the day of a scored run is closed before all else, for it
   * would be open for a second try.
   */
  private replace(open: Session<S> | null, session: Session<S>): StartResult {
    const reopen = this.closeDay(open);
    if (!reopen) return 'blocked';
    const { slot } = this.rules;
    if (!this.store.saveRun(session, slot)) {
      reopen();
      return 'blocked';
    }
    if (open && this.rules.seal(open) === false) {
      // The run first: a day that is open without it could be started anew.
      this.store.saveRun(open, slot);
      reopen();
      // The mode may have read the day while it was closed.
      this.rules.reread?.();
      return 'blocked';
    }
    this._payout.set(null);
    this._run.set(session);
    return 'started';
  }

  /** Close the day of an open scored run. Returns how to open it again, or null when refused. */
  private closeDay(open: Session<S> | null): (() => void) | null {
    if (!open?.day) return () => undefined;
    const { rules, store } = this;
    // A day whose record is lost takes no result.
    store.rebookDaily(rules.mode, open.day);
    return store.closeDaily(rules.mode, open.day, rules.result?.(open.state, open.seed) ?? 0);
  }

  /**
   * Close an unfinished older day; one that is `done` is recorded already. False = what it brought
   * cannot be recorded now. Then it keeps the slot, which is the only place that still has it.
   */
  private close(run: Session<S>, done: string | null): boolean {
    if (run.seed !== done && this.rules.seal(run) === false) return false;
    this.store.clearRun(this.rules.mode, this.rules.slot);
    this._run.set(null);
    return true;
  }

  /** Record a finished run and pay it, exactly once. Safe to call again at any time. */
  private async settle(run: Session<S>): Promise<void> {
    const { rules } = this;
    if (!rules.ready() || !rules.isOver(run.state)) return;
    const pay = () => {
      // Replaced while this waited: whoever took the slot has settled or sealed the run before.
      const stored = this.stored();
      if (stored && stored.seed !== run.seed) return;
      const payout = rules.settle(run);
      // Null must not take away what is already shown, unless that was still waiting to be paid.
      if (payout || this._payout()?.unsaved) this._payout.set(payout);
    };
    await this.locked(pay);
  }

  private apply(run: Session<S>, action: A): Session<S> {
    return step(run, (state, rng) => this.rules.reduce(state, action, rng, run.seed));
  }

  /** Another tab is further: another run, more actions than ours, or nothing left in the slot. */
  private isPassed(own: Session<S>, stored: Session<S> | null): boolean {
    // With free runs a finished one stays to be read until something takes its place.
    if (!stored) return !(this.rules.free && this.rules.isOver(own.state));
    return stored.day !== own.day || stored.seed !== own.seed || stored.state.rev > own.state.rev;
  }

  private say(kind: CourseNotice['kind']): void {
    this._notice.update((old) => ({ n: (old?.n ?? 0) + 1, kind }));
  }
}
