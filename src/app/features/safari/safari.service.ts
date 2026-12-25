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
import { SAFARI_REGIONS } from '../../game/modes/safari/areas';
import { EMPTY_SAFARI_META, addToBook, applyRun, asSafariMeta } from '../../game/modes/safari/meta';
import { areasOf, reduce, startSafari } from '../../game/modes/safari/reduce';
import { bagValue } from '../../game/modes/safari/score';
import { parseSafariState } from '../../game/modes/safari/state';
import type {
  Catch,
  RegionId,
  SafariAction,
  SafariMeta,
  SafariRegion,
  SafariState,
} from '../../game/modes/safari/types';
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
}

/** The news belong to one run; another tab may put a different one on screen. */
interface OwnNews extends RunNews {
  readonly seed: string;
}

const NO_NEWS: RunNews = { found: new Set(), halved: null, record: false };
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
    seal: (run) => void this.settle(run),
    moved: (before, after) => this.moved(before, after),
    reread: () => this._meta.set(this.readMeta()),
  });

  readonly run = this.course.run;
  readonly state = this.course.state;
  readonly notice = this.course.notice;

  private readonly _meta = signal<SafariMeta>(this.readMeta());
  readonly meta = this._meta.asReadonly();
  private readonly _news = signal<OwnNews | null>(null);
  /** Of the run on screen. */
  readonly news = computed<RunNews>(() => {
    const news = this._news();
    return news && news.seed === this.run()?.seed ? news : NO_NEWS;
  });
  private readonly _kept = signal<ReadonlySet<RegionId>>(new Set());
  /** Regions that open without internet. */
  readonly kept = this._kept.asReadonly();

  /** The run that can be continued. */
  readonly open = computed(() => {
    const state = this.state();
    return state && state.phase !== 'end' ? state : null;
  });
  /** The run that is over and still in the slot; its result can be looked at again. */
  readonly over = computed(() => {
    const state = this.state();
    return state?.phase === 'end' ? state : null;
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
    const id = this.run()?.state.region;
    await Promise.all([this.needTraits(), id && this.needRegion(id)]);
    await this.course.settleStored();
  }

  /** Look again which regions open without internet; one is kept a moment after its first use. */
  async lookForKept(): Promise<void> {
    const kept = await Promise.all(SAFARI_REGIONS.map((id) => isKept(id)));
    this._kept.set(new Set(SAFARI_REGIONS.filter((_, i) => kept[i])));
  }

  /** Read the saves again (another tab, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
  }

  /**
   * A new free run. Ask the player first while {@link open} has one: it is given up. 'blocked' also
   * when that run has moved on since, or when a finished one cannot be recorded now.
   */
  async start(id: RegionId): Promise<StartResult> {
    // The course compares from its own start on, but the player was asked before the loading.
    const asked = this.run();
    const [traits, region] = await Promise.all([this.needTraits(), this.needRegion(id)]);
    if (!traits || !region) return 'offline';
    if (!(await this.isRecorded())) return 'blocked';
    if (this.movedOn(asked)) {
      this.refresh();
      return 'blocked';
    }
    const seed = freeSeed();
    return this.course.startFree(startSession('safari', seed, () => startSafari(seed, region)));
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
    return this.regions().get(state.region) ?? null;
  }

  private async needTraits(): Promise<boolean> {
    if (this._traits().length) return true;
    const traits = await this.fetched(TRAITS, this.loadTraits);
    if (traits) this._traits.set(traits);
    return traits !== null;
  }

  private async needRegion(id: RegionId): Promise<SafariRegion | null> {
    const known = this.regions().get(id);
    if (known) return known;
    const region = await this.fetched(id, () => this.loadRegion(id));
    if (region) this.regions.update((all) => new Map(all).set(id, region));
    return region;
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

  /** Record a run that is over or given up, once; free runs pay nothing. */
  private settle({ seed, state }: Session<SafariState>): Payout | null {
    const old = this.readMeta();
    if (old.settled === seed) return null;
    this.keep(seed, state, state.done);
    // The mark would end all further tries, so it has to wait until the living dex is saved too.
    if (state.done.some(({ id }) => !this.collection.isSaved(id))) return null;
    this.change((meta) => applyRun(meta, seed, state, this.regionOf(state)));
    if (state.phase === 'end' && state.banked > old.best) {
      this.tell(seed, () => ({ record: true }));
    }
    return null;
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

  private readMeta(): SafariMeta {
    return this.store.meta('safari', EMPTY_SAFARI_META, asSafariMeta);
  }
}
