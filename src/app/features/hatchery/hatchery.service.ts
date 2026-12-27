/**
 * The session of the Hatchery page: its rules for the shared course of a run, what a run leaves
 * behind, and the answers of the rules that take long enough to be worked out only once per state
 * (docs/hatchery-contract.md, sections 5 and 11). Provided by the page.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { CollectionService } from '../../core/collection/collection.service';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type StartResult } from '../../core/modes/run-course';
import {
  EMPTY_HATCHERY_META,
  applyRun,
  asHatcheryMeta,
  noteChain,
} from '../../game/modes/hatchery/meta';
import { orderState, restored } from '../../game/modes/hatchery/note';
import { reduce } from '../../game/modes/hatchery/reduce';
import { previewPick, startHatchery, type PickPreview } from '../../game/modes/hatchery/start';
import { fitsData, parseHatcheryState } from '../../game/modes/hatchery/state';
import { tipOf, type Tip } from '../../game/modes/hatchery/tip';
import type {
  HatcheryAction,
  HatcheryMeta,
  HatcheryState,
  Order,
  OrderState,
} from '../../game/modes/hatchery/types';
import { visitorReason, type VisitorReason } from '../../game/modes/hatchery/visitors';
import { breaks } from '../../game/modes/hatchery/week';
import { startSession, type Session } from '../../game/run/session';
import { HatcheryAssets } from './hatchery-assets';

type Run = Session<HatcheryState>;

const freeSeed = (): string =>
  `hatchery:free:${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;

/** The parts of a state that decide who comes; places, items and training do not. */
const STOCK = ['week', 'stable', 'eggs', 'orders', 'visitors', 'pairs', 'owned', 'note'] as const;
const sameStock = (a: HatcheryState | null, b: HatcheryState | null): boolean =>
  a === b || (!!a && !!b && STOCK.every((part) => a[part] === b[part]));

@Injectable()
export class HatcheryService {
  private readonly store = inject(ModesStore);
  private readonly assets = inject(HatcheryAssets);
  private readonly collection = inject(CollectionService);

  /** Lines and moves; null until they are loaded. */
  readonly data = this.assets.breeding;
  readonly status = this.assets.status;

  private readonly course = createRunCourse<HatcheryState, HatcheryAction>({
    mode: 'hatchery',
    v: 1,
    settleLock: 'pv-hatchery-settle',
    free: true,
    parse: parseHatcheryState,
    ready: () => this.data() !== null,
    reduce: (state, action, _, seed) => this.reduce(state, action, seed),
    isOver: (state) => state.phase === 'end',
    settle: (run) => {
      this.record(run);
      // Free runs pay nothing; the daily run comes with step E4-4a.
      return null;
    },
    seal: (run) => this.record(run),
    moved: (before, after) => this.moved(before, after),
    reread: () => this._meta.set(this.readMeta()),
  });

  readonly run = this.course.run;
  readonly notice = this.course.notice;
  /** The state on screen, with a note that lost nothing on its way through the save. */
  readonly state = computed(() => {
    const state = this.course.state();
    return state && this.healed(state);
  });

  private readonly _meta = signal<HatcheryMeta>(this.readMeta());
  readonly meta = this._meta.asReadonly();
  /** Seed of the run that the browser refused to record. Known only after a try. */
  private readonly refused = signal<string | null>(null);

  /** The run that can be continued. One that is recorded already is over, whatever the slot says. */
  readonly open = computed(() => {
    const run = this.run();
    if (!run || run.state.phase === 'end' || run.seed === this.meta().settled) return null;
    return run;
  });
  /** The run that is over and still in the slot; its result can be looked at again. */
  readonly over = computed(() => {
    const run = this.run();
    return run?.state.phase === 'end' ? run : null;
  });
  /** Whether everybody who hatched in this run is in the collection, and saved there. */
  readonly isCollected = computed(
    () =>
      this.run()?.state.born.dex.every(
        (dex) => this.collection.isCaught(dex) && this.collection.isSaved(dex),
      ) ?? true,
  );
  /** The run is over, but the browser refused to save what it leaves behind. */
  readonly isUnsaved = computed(() => {
    const over = this.over();
    if (!over) return false;
    const isRefused = this.refused() === over.seed && this.meta().settled !== over.seed;
    return isRefused || !this.isCollected();
  });
  /** False when a newer data file has lost a line or a move of the run: it can only be ended. */
  readonly fits = computed(() => {
    const [state, data] = [this.course.state(), this.data()];
    return !state || !data || state.phase === 'end' || fitsData(state, data);
  });

  /** How sure every open order is, by its number. */
  readonly orderStates = computed<ReadonlyMap<number, OrderState>>(() => {
    const [state, data] = [this.stock(), this.data()];
    if (!state || !data) return new Map();
    return new Map(state.orders.map(({ no }) => [no, orderState(state, no, data)]));
  });

  /** Why each visitor would help. Can take a while: read it only where it is shown. */
  readonly reasons = computed<readonly (VisitorReason | null)[]>(() => {
    const [state, data, seed] = [this.stock(), this.data(), this.run()?.seed];
    if (!state || !data || !seed) return [];
    return state.visitors.map((_, i) => visitorReason(state, i, seed, data));
  });
  private readonly stock = computed(() => (this.fits() ? this.state() : null), {
    equal: sameStock,
  });

  /** States with a note that is whole: all that came out of the rules, and the loaded ones once. */
  private readonly whole = new WeakMap<HatcheryState, HatcheryState>();
  /** What the end of the week would break; asked by the tip and again by the button. */
  private weekEnd: { readonly state: HatcheryState; readonly nos: readonly number[] } | null = null;

  constructor() {
    // Eggs are warmed too, so that the picture is there when they hatch.
    effect(() => {
      const state = this.open()?.state;
      if (!state) return;
      const { offer, stable, eggs, visitors } = state;
      const all = [...offer, ...stable, ...eggs, ...visitors.filter((one) => one !== null)];
      untracked(() => this.assets.warm(all));
    });
    void this.load();
  }

  /** Load (or retry) the data, and make up for what a tab that died did not write any more. */
  async load(): Promise<void> {
    if (!(await this.assets.load())) return;
    this.keepStored();
    await this.course.settleStored();
  }

  /** Read the saves again (another tab, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
    if (!this.isUnsaved()) return;
    // The browser may have room again.
    this.keepStored();
    void this.course.settleStored();
  }

  /**
   * A new free run. Ask the player first while {@link open} has one: it ends. 'blocked' also when
   * that run has moved on since, or when it or a finished one cannot be recorded now.
   */
  async start(): Promise<StartResult> {
    const asked = this.run();
    if (!(await this.assets.load())) return 'offline';
    if (!(await this.isRecorded())) return 'blocked';
    if (this.movedOn(asked)) {
      this.refresh();
      return 'blocked';
    }
    const seed = freeSeed();
    const build = () => startHatchery(seed, { weeks: 12 }, this.data()!);
    return this.course.startFree(startSession('hatchery', seed, build));
  }

  async resume(): Promise<boolean> {
    const isThere = await this.course.resume();
    this.keepStored();
    return isThere;
  }

  /** Apply one action; it is saved at once, before anything is shown of it. */
  dispatch(action: HatcheryAction): Promise<void> {
    return this.course.dispatch(action);
  }

  /** The certain orders that an action would make uncertain: ask the player before it. */
  broken(action: HatcheryAction): readonly Order[] {
    const [state, data] = [this.state(), this.data()];
    if (!state || !data || !this.fits()) return [];
    let nos: readonly number[];
    if (action.t === 'endWeek') {
      if (this.weekEnd?.state !== state) this.weekEnd = { state, nos: breaks(state, action, data) };
      nos = this.weekEnd.nos;
    } else nos = breaks(state, action, data);
    return state.orders.filter(({ no }) => nos.includes(no));
  }

  /** What a run with these animals would begin with. */
  preview(ids: readonly number[]): PickPreview | null {
    const [run, state, data] = [this.run(), this.state(), this.data()];
    if (!run || state?.phase !== 'pick' || !data || !this.fits()) return null;
    return previewPick(state, ids, run.seed, data);
  }

  tip(): Tip | null {
    const [state, data] = [this.state(), this.data()];
    return state && data && this.fits() ? tipOf(state, data) : null;
  }

  private reduce(state: HatcheryState, action: HatcheryAction, seed: string): HatcheryState {
    const from = this.healed(state);
    const next = reduce(from, action, seed, this.data()!);
    if (next === from) return state;
    this.whole.set(next, next);
    return next;
  }

  /** A loaded state is searched once more for what its note has lost; that is needed only once. */
  private healed(state: HatcheryState): HatcheryState {
    const data = this.data();
    if (!data || state.phase === 'end' || !fitsData(state, data)) return state;
    let own = this.whole.get(state);
    if (!own) {
      own = restored(state, data);
      this.whole.set(state, own).set(own, own);
    }
    return own;
  }

  /** Whether an open run is there now that is not the one of `asked`, or further. */
  private movedOn(asked: Run | null): boolean {
    const { settled } = this.readMeta();
    return [this.course.stored(), this.run()].some(
      (now) =>
        now &&
        now.state.phase !== 'end' &&
        now.seed !== settled &&
        (now.seed !== asked?.seed || now.state.rev > asked.state.rev),
    );
  }

  /**
   * Whether the finished run of the slot is in the saved progress. If the browser refused that, the
   * slot is the only place that still has its points, so it must not be overwritten.
   */
  private async isRecorded(): Promise<boolean> {
    const stored = this.course.stored();
    const own = this.run();
    // The end may be known only on screen, when its last save was refused.
    const old = stored && own?.seed === stored.seed ? own : stored;
    if (old?.state.phase !== 'end') return true;
    if (old !== own) this.refresh();
    await this.course.settleStored();
    return this.readMeta().settled === old.seed;
  }

  private moved(before: HatcheryState, { state }: Run): void {
    if (state.week !== before.week) this.keep(state);
  }

  private keepStored(): void {
    const run = this.run();
    if (run) this.keep(run.state);
  }

  /**
   * Who hatched joins the collection at once, and the longest chain is written down. That can be
   * repeated at any time, and has to be when a run is opened: a tab may have died right before.
   */
  private keep(state: HatcheryState): void {
    this.collect(state);
    const meta = this.readMeta();
    if (noteChain(meta, state) === meta) return;
    this._meta.set(this.change((old) => noteChain(old, state)));
  }

  /** They are no catches: the diary and the week pass do not count them. */
  private collect({ born }: HatcheryState): void {
    for (const dex of born.dex) {
      const shiny = born.shiny.includes(dex);
      const isKnown = this.collection.isCaught(dex) && this.collection.isSaved(dex);
      if (isKnown && (!shiny || this.collection.isShiny(dex))) continue;
      this.collection.register(dex, { shiny, source: 'hatchery' });
    }
  }

  /**
   * What a run leaves behind, and the mark that ends all further tries. False when the browser
   * refused to save it: then the run must stay in its slot.
   */
  private record({ seed, state }: Run): boolean {
    if (this.readMeta().settled === seed) return true;
    // Here too, for a run that another tab has saved and this one never opened.
    this.collect(state);
    this.change((meta) => applyRun(meta, seed, state));
    // Read again, because only that tells whether it was saved.
    const next = this.readMeta();
    this._meta.set(next);
    const isRecorded = next.settled === seed;
    this.refused.set(isRecorded ? null : seed);
    return isRecorded;
  }

  private change(change: (meta: HatcheryMeta) => HatcheryMeta): HatcheryMeta {
    return this.store.updateMeta('hatchery', EMPTY_HATCHERY_META, asHatcheryMeta, change);
  }

  private readMeta(): HatcheryMeta {
    return this.store.meta('hatchery', EMPTY_HATCHERY_META, asHatcheryMeta);
  }
}
