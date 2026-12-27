/**
 * A tiny made-up mode for the specs of the course of a run: count up to {@link GOAL}. It keeps
 * its records the way the contracts of the modes ask for, and writes down what the course calls.
 */
import {
  EnvironmentInjector,
  createEnvironmentInjector,
  runInInjectionContext,
} from '@angular/core';
import { createWatch } from '@angular/core/primitives/signals';
import { TestBed } from '@angular/core/testing';
import type { ModeId } from '../../game/modes/mode-ids';
import { startSession, type Session } from '../../game/run/session';
import { asCount, isRecord, type Guard } from '../storage/guards';
import { ModesStore } from './modes.store';
import { createRunCourse, type Payout, type RunCourse } from './run-course';

export const MODE: ModeId = 'safari';
export const GOAL = 3;
export const COINS = 40;
export const LOCK = 'pv-safari-settle';

export interface Counter {
  readonly rev: number;
  readonly count: number;
  /** What the generator of the session gave at every action. */
  readonly rolls: readonly number[];
  /** The seed the rules were told. */
  readonly seed: string;
}
/** 'wait' is refused. */
export type CounterAction = 'add' | 'wait';

export interface CounterMeta {
  /** Seed of the last recorded run, settled or sealed: the guard against counting it twice. */
  readonly settled: string | null;
  readonly runs: number;
  /** `seed count` of every run given up. */
  readonly given: readonly string[];
}

const EMPTY: CounterMeta = { settled: null, runs: 0, given: [] };
const asMeta: Guard<CounterMeta> = (v) =>
  isRecord(v) && Array.isArray(v['given']) ? (v as unknown as CounterMeta) : undefined;

const parse = (raw: unknown): Counter | null =>
  isRecord(raw) && asCount(raw['count']) !== undefined && Array.isArray(raw['rolls'])
    ? (raw as unknown as Counter)
    : null;

const session = (seed: string, day?: string): Session<Counter> =>
  startSession(MODE, seed, () => ({ rev: 0, count: 0, rolls: [], seed: '' }), { day });

export const dailyRun = (day: string) => session(`safari:${day}`, day);
export const freeRun = (name: string) => session(`safari:free:${name}`);

/** One open page of the mode; the storage is shared with the others. */
export class CounterTab {
  private readonly injector: EnvironmentInjector;
  readonly store: ModesStore;
  readonly course: RunCourse<Counter, CounterAction>;
  /** What the course called, in order. */
  readonly calls: string[] = [];
  /** False = the data is missing. */
  ready = true;
  /** What the page shows of the progress; new only once the course says so. */
  meta: CounterMeta;

  /** `free` = the mode saves free runs; `fit` = it can put a saved count right for a seed. */
  constructor(free = true, fit?: (state: Counter, seed: string) => Counter | null) {
    this.injector = createEnvironmentInjector([ModesStore], TestBed.inject(EnvironmentInjector));
    this.store = this.injector.get(ModesStore);
    this.meta = this.readMeta();
    this.course = runInInjectionContext(this.injector, () =>
      createRunCourse<Counter, CounterAction>({
        mode: MODE,
        v: 1,
        settleLock: LOCK,
        free,
        parse,
        ...(fit && { fit }),
        ready: () => this.ready,
        reduce: (state, action, rng, seed) =>
          action === 'wait' || state.count >= GOAL
            ? state
            : {
                rev: state.rev + 1,
                count: state.count + 1,
                rolls: [...state.rolls, rng.int(1, 1000)],
                seed,
              },
        isOver: (state) => state.count >= GOAL,
        settle: (run) => this.settle(run),
        seal: (run) => this.seal(run),
        result: ({ count }) => count,
        moved: (before, after) =>
          this.calls.push(`moved ${before.count}-${after.state.count}, saved ${this.saved()}`),
        reread: () => {
          this.meta = this.readMeta();
          this.calls.push('reread');
        },
      }),
    );
  }

  private settle({ seed, day }: Session<Counter>): Payout | null {
    this.calls.push(`settle ${seed}`);
    if (this.readMeta().settled === seed) return null;
    const payout = day ? this.store.payDaily(MODE, day, GOAL, COINS) : null;
    if (payout?.unsaved) return payout;
    this.change((meta) => ({ ...meta, settled: seed, runs: meta.runs + 1 }));
    return payout;
  }

  private seal({ seed, day, state }: Session<Counter>): boolean {
    this.calls.push(`seal ${seed} ${state.count}`);
    if (this.readMeta().settled === seed) return true;
    return this.store.sealDaily(MODE, day, state.count, () => {
      const given = `${seed} ${state.count}`;
      this.change((meta) => ({ ...meta, settled: seed, given: [...meta.given, given] }));
      return this.readMeta().settled === seed;
    });
  }

  private change(how: (meta: CounterMeta) => CounterMeta): void {
    this.meta = this.store.updateMeta(MODE, EMPTY, asMeta, how);
  }

  private readMeta(): CounterMeta {
    return this.store.meta(MODE, EMPTY, asMeta);
  }

  /** The count in the slot. */
  private saved(): number | null {
    return this.store.run(MODE, 1, parse)?.state.count ?? null;
  }

  /** `seed count` of the run on screen and of the one in the slot. */
  get shown(): string | null {
    return text(this.course.run());
  }
  get slot(): string | null {
    return text(this.store.run(MODE, 1, parse));
  }

  daily(): ReturnType<RunCourse<Counter, CounterAction>['startDaily']> {
    return this.course.startDaily((today) => Promise.resolve(dailyRun(today)));
  }

  async add(times = 1): Promise<void> {
    for (let i = 0; i < times; i++) await this.course.dispatch('add');
  }

  /** The names of the signals in the order they change from now on. */
  watch(): string[] {
    const order: string[] = [];
    const { run, notice } = this.course;
    for (const [name, read] of Object.entries({ run, notice })) {
      const watch = createWatch(
        () => void read(),
        () => order.push(name),
        false,
      );
      watch.run();
    }
    return order;
  }

  close(): void {
    if (!this.injector.destroyed) this.injector.destroy();
  }
}

const text = (run: Session<Counter> | null): string | null =>
  run && `${run.seed} ${run.state.count}`;
