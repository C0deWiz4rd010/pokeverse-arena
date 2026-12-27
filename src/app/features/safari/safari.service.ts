/**
 * The session of the Safari page: its data, its rules for the shared course of a run, and what a
 * run leaves behind (stars, the Safari book, the collection). Provided by the page. Pages that only
 * link to the Safari read `peekSafari` of game/modes/safari/meta instead.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { SAFARI_LOADER, isKept } from '../../core/api/safari-data';
import { TRAIT_INDEX_LOADER, type Trait } from '../../core/api/trait-index';
import { CollectionService } from '../../core/collection/collection.service';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type Payout, type StartResult } from '../../core/modes/run-course';
import { recordProgress } from '../../core/progress/record';
import { dailyKey } from '../../game/daily/daily';
import { SAFARI_REGIONS, dailyRegion } from '../../game/modes/safari/areas';
import { dailySeed, dailyStateOf, type SafariDailyState } from '../../game/modes/safari/daily';
import {
  EMPTY_SAFARI_META,
  addToBook,
  applyRun,
  asSafariMeta,
  markComplete,
} from '../../game/modes/safari/meta';
import { areasOf, reduce, seenAhead, startSafari } from '../../game/modes/safari/reduce';
import { KIT, type KitItem } from '../../game/modes/safari/risk';
import { bagValue, dailyCoins, kitFor } from '../../game/modes/safari/score';
import { parseSafariState } from '../../game/modes/safari/state';
import type {
  Catch,
  Rank,
  RegionId,
  SafariAction,
  SafariArea,
  SafariMeta,
  SafariRegion,
  SafariState,
} from '../../game/modes/safari/types';
import { dailyRunStreak, type DailyRunRecord } from '../../game/run/daily-run';
import { startSession, type Session } from '../../game/run/session';

/** 'offline' = the traits or the region of the run on screen cannot be had. */
export type SafariStatus = 'loading' | 'ready' | 'offline';

/** What the page saw of a run and the save does not keep; gone after a reload. */
export interface RunNews {
  /** `area:species` pairs that were new in the Safari book. */
  readonly found: ReadonlySet<string>;
  /** Points the backpack lost because it counted half; null = the end was not seen. */
  readonly halved: number | null;
  /** More points than ever before. */
  readonly record: boolean;
  /** The rank that its stars opened. */
  readonly rank: Rank | null;
  /** The equipment that its stars brought. */
  readonly kit: readonly KitItem[];
}

/** The news belong to one run; another tab may put a different one on screen. */
interface OwnNews extends RunNews {
  readonly seed: string;
}

/** The one scored run of today. */
export interface SafariDaily {
  readonly state: SafariDailyState;
  readonly region: RegionId;
  /** The run itself while the slot has it, open or over. */
  readonly run: SafariState | null;
  /** The result once it is done. */
  readonly points: number;
  /** Days in a row. */
  readonly streak: number;
}

const NO_NEWS: RunNews = { found: new Set(), halved: null, record: false, rank: null, kit: [] };
const TRAITS = 'traits';

const freeSeed = (): string =>
  `safari:free:${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;

@Injectable()
export class SafariService {
  private readonly store = inject(ModesStore);
  private readonly collection = inject(CollectionService);
  private readonly loadTraits = inject(TRAIT_INDEX_LOADER);
  private readonly loadRegion = inject(SAFARI_LOADER);

  private readonly _traits = signal<readonly Trait[]>([]);
  /** Index `id - 1`; empty until they are loaded. */
  readonly traits = this._traits.asReadonly();
  private readonly regions = signal<ReadonlyMap<RegionId, SafariRegion>>(new Map());
  /** What the last try could not load. */
  private readonly missing = signal<ReadonlySet<string>>(new Set());

  private readonly course = createRunCourse<SafariState, SafariAction>({
    mode: 'safari',
    v: 1,
    settleLock: 'pv-safari-settle',
    free: true,
    parse: parseSafariState,
    // Without the file of the region the rules still allow to end the run.
    ready: () => this._traits().length > 0,
    reduce: (state, action, _, seed) =>
      reduce(state, action, seed, { region: this.regionOf(state), traits: this._traits() }),
    isOver: (state) => state.phase === 'end',
    settle: (run) => this.settle(run),
    seal: (run) => this.seal(run),
    result: ({ banked }) => banked,
    moved: (before, after) => this.moved(before, after),
    reread: () => {
      this._meta.set(this.readMeta());
      this.readDaily();
    },
  });

  readonly today = this.course.today;
  readonly run = this.course.run;
  readonly state = this.course.state;
  readonly notice = this.course.notice;
  /** Coins of the daily run on screen; null for free runs and after a reload. */
  readonly payout = this.course.payout;

  private readonly _meta = signal<SafariMeta>(this.readMeta());
  readonly meta = this._meta.asReadonly();
  /** Level of the equipment that all stars so far have brought; free runs start with it. */
  readonly kit = computed(() => kitFor(this.meta().stars));
  /** Something is in the Safari book, or a run was finished: one given up leaves only its catches. */
  readonly hasBook = computed(() => {
    const { runs, book } = this.meta();
    return runs > 0 || Object.keys(book).length > 0;
  });
  private readonly _daily = signal<DailyRunRecord>(this.store.daily('safari'));
  private readonly _news = signal<OwnNews | null>(null);
  /** Of the run on screen. */
  readonly news = computed<RunNews>(() => {
    const news = this._news();
    return news && news.seed === this.run()?.seed ? news : NO_NEWS;
  });
  private readonly _kept = signal<ReadonlySet<RegionId>>(new Set());
  /** Regions that open without internet. */
  readonly kept = this._kept.asReadonly();

  /**
   * The run that can be continued. One that is recorded already is over, even if the slot still has
   * it from before its end because the browser refused that last save.
   */
  readonly open = computed(() => {
    const run = this.run();
    if (!run || run.state.phase === 'end' || run.seed === this.meta().settled) return null;
    return run.state;
  });
  /** The run that is over and still in the slot; its result can be looked at again. */
  readonly over = computed(() => {
    const state = this.state();
    return state?.phase === 'end' ? state : null;
  });
  /** Where today's scored run stands. */
  readonly daily = computed<SafariDaily>(() => {
    const today = this.today();
    const record = this._daily();
    const isOwn = this.run()?.day === today;
    const open = isOwn ? this.open() : null;
    return {
      state: dailyStateOf(record, open && today, today),
      region: dailyRegion(today),
      run: open ?? (isOwn ? this.over() : null),
      points: record.result,
      streak: dailyRunStreak(record, today),
    };
  });
  /** The open run is the daily one of an earlier day, and ending it still pays. */
  readonly overdue = computed(() => {
    const day = this.run()?.day;
    const { key, finished } = this._daily();
    return this.open() !== null && day === key && !finished && day !== this.today();
  });
  /** Whether a scored run that ends today can still pay under the limit of all modes. */
  readonly hasCoinsLeft = computed(() => {
    // The ledger is not cached: these say when to read it again.
    this.store.coins();
    this.today();
    return this.store.coinsLeft() > 0;
  });
  /** The region of the run on screen, once its file is there. */
  readonly region = computed(() => {
    const state = this.state();
    return state && this.regionOf(state);
  });
  /** The three areas of the run; null also when a newer file no longer has one of them. */
  readonly areas = computed(() => {
    const state = this.state();
    const region = this.region();
    return state && region && areasOf(state, region);
  });
  readonly status = computed<SafariStatus>(() => {
    const id = this.state()?.region;
    const missing = this.missing();
    if (missing.has(TRAITS) || (id && missing.has(id))) return 'offline';
    return this._traits().length && (!id || this.regions().has(id)) ? 'ready' : 'loading';
  });

  constructor() {
    const region = computed(() => this.run()?.state.region);
    // Another tab may bring a run in another region.
    effect(() => {
      region();
      untracked(() => void this.load());
    });
  }

  /** Load (or retry) what the run on screen needs, and settle one left unsettled. */
  async load(): Promise<void> {
    const run = this.course.stored();
    if (run) this.mend(run);
    const id = this.run()?.state.region;
    await Promise.all([this.needTraits(), id && this.needRegion(id)]);
    await this.course.settleStored();
  }

  /** The file of a region for the Safari book; null while {@link openRegion} has not brought it. */
  regionData(id: RegionId): SafariRegion | null {
    return this.regions().get(id) ?? null;
  }

  /** Whether the last try to get this region, or the names of the species, failed. */
  isMissing(id: RegionId): boolean {
    return this.missing().has(id) || this.missing().has(TRAITS);
  }

  /** Load a region to leaf through it, whatever run is on screen. */
  async openRegion(id: RegionId): Promise<void> {
    await Promise.all([this.needTraits(), this.needRegion(id)]);
  }

  /** Who waits at the next step on each way of an area, once the binoculars were used for it. */
  seenIn(area: SafariArea): ReturnType<typeof seenAhead> {
    const run = this.run();
    return run ? seenAhead(run.state, run.seed, area) : [];
  }

  /** Choose the rank of the free runs; it stays chosen. One that is not open yet is ignored. */
  pickRank(pick: Rank): void {
    this.change((meta) => (pick <= meta.rank ? { ...meta, pick } : meta));
  }

  /** Look again which regions open without internet; one is kept a moment after its first use. */
  async lookForKept(): Promise<void> {
    const kept = await Promise.all(SAFARI_REGIONS.map((id) => isKept(id)));
    this._kept.set(new Set(SAFARI_REGIONS.filter((_, i) => kept[i])));
  }

  /** Read the saves again (another tab, a new day, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
  }

  /**
   * A new free run on the chosen rank, with the equipment earned so far. Ask the player first while
   * {@link open} has one: it is given up. 'blocked' also when that run has moved on since, or when a
   * finished one cannot be recorded now.
   */
  async start(id: RegionId): Promise<StartResult> {
    const { pick } = this.meta();
    const region = await this.prepare(id);
    if (typeof region === 'string') return region;
    // Read now: a run that was over may have been recorded only just now, with new stars.
    const kit = kitFor(this.readMeta().stars);
    const seed = freeSeed();
    return this.course.startFree(
      startSession('safari', seed, () => startSafari(seed, region, pick, kit)),
    );
  }

  /**
   * Today's one scored run, or the same run again when it is there already. Always on rank 1 and
   * without equipment, so it is the same for everybody. Ask first, as for {@link start}.
   */
  async startDaily(): Promise<StartResult> {
    const day = dailyKey();
    const ready = await this.prepare(dailyRegion(day), day);
    if (typeof ready === 'string') return ready;
    const result = await this.course.startDaily(async (today) => {
      // Midnight may have passed meanwhile, and with it the region.
      const region = await this.needRegion(dailyRegion(today));
      const seed = dailySeed(today);
      return (
        region && startSession('safari', seed, () => startSafari(seed, region), { day: today })
      );
    });
    this.readDaily();
    return result;
  }

  /** The region of a new run, or why none can start. A stored run of `day` is no obstacle. */
  private async prepare(
    id: RegionId,
    day?: string,
  ): Promise<SafariRegion | Exclude<StartResult, 'started'>> {
    // The course compares from its own start on, but the player was asked before the loading.
    const asked = this.run();
    const [traits, region] = await Promise.all([this.needTraits(), this.needRegion(id)]);
    if (!traits || !region) return 'offline';
    if (!(await this.isRecorded())) return 'blocked';
    if (this.movedOn(asked) && (!day || this.course.stored()?.day !== day)) {
      this.refresh();
      return 'blocked';
    }
    return region;
  }

  /** Whether an open run is there now that is not the one of `asked`, or further. */
  private movedOn(asked: Session<SafariState> | null): boolean {
    return [this.course.stored(), this.run()].some(
      (now) =>
        now &&
        now.state.phase !== 'end' &&
        (now.seed !== asked?.seed || now.state.rev > asked.state.rev),
    );
  }

  /**
   * Whether the finished run of the slot is in the saved progress. If the browser refused that, the
   * slot is the only place that still has its stars, so it must not be overwritten.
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

  resume(): Promise<boolean> {
    return this.course.resume();
  }

  /** Apply one action; it is saved at once, before anything is shown of it. */
  dispatch(action: SafariAction): Promise<void> {
    return this.course.dispatch(action);
  }

  private regionOf(state: SafariState): SafariRegion | null {
    return this.regionData(state.region);
  }

  private async needTraits(): Promise<boolean> {
    if (this._traits().length) return true;
    const traits = await this.fetched(TRAITS, this.loadTraits);
    if (traits) this._traits.set(traits);
    return traits !== null;
  }

  private async needRegion(id: RegionId): Promise<SafariRegion | null> {
    const known = this.regions().get(id);
    const region = known ?? (await this.fetched(id, () => this.loadRegion(id)));
    if (!region) return null;
    if (!known) this.regions.update((all) => new Map(all).set(id, region));
    this.stamp(region);
    return region;
  }

  /** The last species of an area may have come home while the file of its region was missing. */
  private stamp(region: SafariRegion): void {
    const meta = this.readMeta();
    if (markComplete(meta, region) !== meta) this.change((now) => markComplete(now, region));
  }

  private async fetched<T>(name: string, load: () => Promise<T>): Promise<T | null> {
    const mark = (lost: boolean) =>
      this.missing.update((old) => {
        const next = new Set(old);
        if (lost) next.add(name);
        else next.delete(name);
        return next;
      });
    mark(false);
    try {
      return await load();
    } catch {
      mark(true);
      return null;
    }
  }

  /** After every action: what has just become safe is written down at once. */
  private moved(before: SafariState, { seed, state }: Session<SafariState>): void {
    if (state.looks < before.looks && !this.meta().looked) {
      this.change((meta) => ({ ...meta, looked: true }));
    }
    if (state.done === before.done) return;
    const added = state.done.slice(before.done.length);
    this.keep(seed, state, added);
    // The diary counts, so it hears of each catch only here and never again when settling.
    for (const { id } of added) recordProgress({ kind: 'catch', dex: id });
    if (state.phase === 'end') {
      const halved = bagValue(added) - (state.banked - before.banked);
      this.tell(seed, () => ({ halved }));
    }
  }

  /** Catches that are safe go to the collection and the Safari book. Both are sets. */
  private keep(seed: string, state: SafariState, catches: readonly Catch[]): void {
    const { book } = this.readMeta();
    const found = catches.filter(({ id, a }) => !book[a]?.includes(id));
    this.tell(seed, (news) => ({
      found: new Set([...news.found, ...found.map(({ id, a }) => `${a}:${id}`)]),
    }));
    for (const { id } of catches) this.collection.register(id, { source: 'safari' });
    this.change((meta) => addToBook(meta, catches, this.regionOf(state)));
  }

  /** Record a run that is over, once. The daily one is paid first; free runs pay nothing. */
  private settle(run: Session<SafariState>): Payout | null {
    this.mend(run);
    if (this.readMeta().settled === run.seed) return null;
    const { banked } = run.state;
    const payout = run.day
      ? this.store.payDaily('safari', run.day, banked, dailyCoins(banked))
      : null;
    this.readDaily();
    // What the browser refused to save is tried again, so the run must not count as recorded.
    if (!payout?.unsaved) this.record(run);
    return payout;
  }

  /**
   * Without the record of its day a run would earn nothing, and the day could be started twice. So
   * a day whose record is gone is booked again, and closed if its run is recorded (and paid) already.
   */
  private mend({ seed, day, state }: Session<SafariState>): void {
    if (!day) return;
    this.store.rebookDaily('safari', day);
    const { key, finished } = this.store.daily('safari');
    if (key === day && !finished && this.readMeta().settled === seed) {
      this.store.finishDaily('safari', state.banked, day);
    }
    this.readDaily();
  }

  /**
   * Record an open run that is given up. A daily one keeps its safe points, but earns nothing.
   * False = the browser refused, so the run must stay in its slot.
   */
  private seal(run: Session<SafariState>): boolean {
    this.mend(run);
    const isRecorded = () => this.readMeta().settled === run.seed;
    const isSealed = this.store.sealDaily('safari', run.day, run.state.banked, () => {
      if (!isRecorded()) this.record(run);
      return isRecorded();
    });
    // The run goes on, so the page must not show it as recorded.
    if (!isSealed) this._meta.set(this.readMeta());
    this.readDaily();
    return isSealed;
  }

  /** What a run leaves behind, and the mark that ends all further tries. */
  private record({ seed, state }: Session<SafariState>): void {
    const { best, rank, stars } = this.readMeta();
    this.keep(seed, state, state.done);
    // So the mark has to wait until the living dex is saved too.
    if (state.done.some(({ id }) => !this.collection.isSaved(id))) return;
    if (state.phase === 'end') recordProgress({ kind: 'activity', what: 'safari' });
    this.change((meta) => applyRun(meta, seed, state, this.regionOf(state)));
    if (state.phase !== 'end') return;
    const now = this.meta();
    this.tell(seed, () => ({
      record: state.banked > best,
      rank: now.rank > rank ? now.rank : null,
      kit: KIT.slice(kitFor(stars), kitFor(now.stars)),
    }));
  }

  /** Add to the news of the run with this `seed`; those of another run end with it. */
  private tell(seed: string, add: (news: RunNews) => Partial<RunNews>): void {
    this._news.update((old) => {
      const news = old?.seed === seed ? old : { ...NO_NEWS, seed };
      return { ...news, ...add(news) };
    });
  }

  private change(how: (old: SafariMeta) => SafariMeta): void {
    this._meta.set(this.store.updateMeta('safari', EMPTY_SAFARI_META, asSafariMeta, how));
  }

  private readDaily(): void {
    this._daily.set(this.store.daily('safari'));
  }

  private readMeta(): SafariMeta {
    return this.store.meta('safari', EMPTY_SAFARI_META, asSafariMeta);
  }
}
