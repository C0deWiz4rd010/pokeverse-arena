/**
 * The session of the Dex Poker page: its rules for the shared course of a run, and what a run
 * leaves behind (rounds won, best hand, combo book, the coins of the day). Provided by the page.
 * Pages that only link to Dex Poker read `peekPoker` of game/modes/poker/meta instead.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type Payout, type StartResult } from '../../core/modes/run-course';
import { recordProgress } from '../../core/progress/record';
import { dailyKey } from '../../game/daily/daily';
import { openCharms } from '../../game/modes/poker/charms';
import { dailySeed, dailyStateOf, type PokerDailyState } from '../../game/modes/poker/daily';
import { dailyDeck, openDecks } from '../../game/modes/poker/decks';
import { mergeBooks } from '../../game/modes/poker/book';
import {
  EMPTY_META,
  applyRun,
  asPokerMeta,
  dailyCoins,
  learn,
  pickStake,
} from '../../game/modes/poker/meta';
import { reduce, startPoker } from '../../game/modes/poker/reduce';
import { DAILY_POOL, parsePokerState } from '../../game/modes/poker/state';
import { ROUNDS } from '../../game/modes/poker/targets';
import type {
  CharmId,
  DeckId,
  PokerAction,
  PokerHints,
  PokerMeta,
  PokerState,
} from '../../game/modes/poker/types';
import { dailyRunStreak, type DailyRunRecord } from '../../game/run/daily-run';
import { startSession, type Session } from '../../game/run/session';
import { PokerAssets } from './poker-assets';

/** What the end of a run brought; gone after a reload. */
export interface RunNews {
  /** The best hand of all runs. */
  readonly record: boolean;
  /** Opened by the rounds won. */
  readonly decks: readonly DeckId[];
  readonly charms: readonly CharmId[];
  /** Opened by a win, for the deck of the run; null while that deck itself is not open yet. */
  readonly stake: number | null;
}

/** The one scored run of today. */
export interface PokerDaily {
  readonly state: PokerDailyState;
  readonly deckId: DeckId;
  /** Tells its bosses, which are the same for everybody. */
  readonly seed: string;
  /** The run itself while the slot has it, open or over. */
  readonly run: Session<PokerState> | null;
  /** Rounds won, once it is done. */
  readonly rounds: number;
  /** Days in a row. */
  readonly streak: number;
}

const NO_NEWS: RunNews = { record: false, decks: [], charms: [], stake: null };

const freeSeed = (): string =>
  `poker:free:${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;

@Injectable()
export class PokerService {
  private readonly store = inject(ModesStore);
  private readonly assets = inject(PokerAssets);

  readonly traits = this.assets.traits;
  readonly status = this.assets.status;

  private readonly course = createRunCourse<PokerState, PokerAction>({
    mode: 'poker',
    v: 1,
    settleLock: 'pv-poker-settle',
    free: true,
    parse: parsePokerState,
    ready: () => this.traits().length > 0,
    reduce: (state, action, _, seed) => reduce(state, action, seed, this.traits()),
    isOver: (state) => state.phase === 'end',
    settle: (run) => this.settle(run),
    seal: (run) => this.seal(run),
    result: ({ cleared }) => cleared,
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

  private readonly _meta = signal<PokerMeta>(this.readMeta());
  /** Hints done on this page. The browser may refuse to save them, and they stay done all the same. */
  private readonly done = signal<Partial<PokerHints>>({});
  readonly meta = computed<PokerMeta>(() => this.withDone(this._meta()));

  private readonly _daily = signal<DailyRunRecord>(this.store.daily('poker'));

  /** The news belong to one run; another tab may put a different one on screen. */
  private readonly _news = signal<{ readonly seed: string; readonly news: RunNews } | null>(null);
  readonly news = computed<RunNews>(() => {
    const own = this._news();
    return own && own.seed === this.run()?.seed ? own.news : NO_NEWS;
  });

  private readonly _paid = signal<{ seed: string; round: number; marks: number } | null>(null);
  /** The Marks of the round just won; null when this page did not see it won. */
  readonly paid = computed(() => {
    const paid = this._paid();
    const run = this.run();
    return paid && paid.seed === run?.seed && paid.round === run.state.round ? paid.marks : null;
  });

  /**
   * The run that can be continued. One that is recorded already is over, even if the slot still has
   * it from before its end because the browser refused that last save.
   */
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
  /** The combo book with the combos of the open run, which come into the save at its end. */
  readonly book = computed(() => {
    const open = this.open();
    const { book } = this.meta();
    return open ? mergeBooks(book, open.state.book) : book;
  });
  /** There is something to see in it, or the player knows what it is about. */
  readonly hasBook = computed(() => this.meta().runs > 0 || this.book() !== EMPTY_META.book);
  /** Where today's scored run stands. */
  readonly daily = computed<PokerDaily>(() => {
    const today = this.today();
    const record = this._daily();
    const isOwn = this.run()?.day === today;
    const state = dailyStateOf(record, isOwn && this.open() ? today : null, today);
    const run = state === 'done' ? this.over() : this.open();
    return {
      state,
      deckId: dailyDeck(today),
      seed: dailySeed(today),
      run: isOwn ? run : null,
      rounds: record.result,
      streak: dailyRunStreak(record, today),
    };
  });
  /** The open run is the daily one of an earlier day, and ending it still pays. */
  readonly overdue = computed(() => {
    const day = this.run()?.day;
    const { key, finished } = this._daily();
    return this.open() !== null && day === key && !finished && day !== this.today();
  });
  /** The most coins that today's run can still bring under the limit of all modes. */
  readonly coinsLeft = computed(() => {
    // The ledger is not cached: these say when to read it again.
    this.store.coins();
    this.today();
    return Math.min(dailyCoins(ROUNDS, false), this.store.coinsLeft());
  });

  constructor() {
    // The pictures of a deck come before the cards are dealt, those on offer with the shop.
    effect(() => {
      const state = this.open()?.state;
      if (state) untracked(() => this.assets.warm([...state.deck, ...(state.shop?.cards ?? [])]));
    });
    void this.load();
  }

  /** Load (or retry) the data, and settle a run left unsettled. */
  async load(): Promise<void> {
    const run = this.course.stored();
    if (run) this.mend(run);
    if (await this.assets.load()) await this.course.settleStored();
  }

  /** Read the saves again (another tab, a new day, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
  }

  /**
   * A new free run, at the highest open stake if `stake` is not open yet. Ask the player first while
   * {@link open} has one: it ends. 'blocked' also when that run has moved on since, or when it or a
   * finished one cannot be recorded now.
   */
  async start(deckId: DeckId, stake = 1): Promise<StartResult> {
    const refused = await this.prepare();
    if (refused) return refused;
    const seed = freeSeed();
    const pool = this.roundsWon();
    const pick = pickStake(this.readMeta(), deckId, stake).pick[deckId];
    const result = await this.course.startFree(
      startSession('poker', seed, () => startPoker(seed, deckId, pick, pool)),
    );
    if (result === 'started' && this.meta().pick[deckId] !== pick) {
      this._meta.set(
        this.store.updateMeta('poker', EMPTY_META, asPokerMeta, (meta) =>
          pickStake(this.withDone(meta), deckId, pick),
        ),
      );
    }
    return result;
  }

  /**
   * Today's one scored run, or the same run again when it is there already. Always at stake 1 and
   * with all charms, so it is the same for everybody. Ask first, as for {@link start}.
   */
  async startDaily(): Promise<StartResult> {
    const refused = await this.prepare(dailyKey());
    if (refused) return refused;
    const result = await this.course.startDaily((today) => {
      const seed = dailySeed(today);
      const build = () => startPoker(seed, dailyDeck(today), 1, DAILY_POOL);
      return Promise.resolve(startSession('poker', seed, build, { day: today }));
    });
    this.readDaily();
    return result;
  }

  /** Why no new run can start now, or null. A stored run of `day` is no obstacle. */
  private async prepare(day?: string): Promise<Exclude<StartResult, 'started'> | null> {
    // The course compares from its own start on, but the player was asked before the loading.
    const asked = this.run();
    if (!(await this.assets.load())) return 'offline';
    if (!(await this.isRecorded())) return 'blocked';
    if (!this.movedOn(asked) || (day && this.course.stored()?.day === day)) return null;
    this.refresh();
    return 'blocked';
  }

  resume(): Promise<boolean> {
    return this.course.resume();
  }

  /** Apply one action; it is saved at once, before anything is shown of it. */
  dispatch(action: PokerAction): Promise<void> {
    return this.course.dispatch(action);
  }

  /** The player did what a hint is about. That ends it here even if the browser cannot save it. */
  learn(hint: keyof PokerHints): void {
    const seed = this.run()?.seed;
    if (!seed || learn(this.meta(), hint, seed) === this.meta()) return;
    this.done.update((done) => ({ ...done, [hint]: hint === 'star' ? seed : true }));
    this._meta.set(
      this.store.updateMeta('poker', EMPTY_META, asPokerMeta, (meta) => this.withDone(meta)),
    );
  }

  private withDone(meta: PokerMeta): PokerMeta {
    const { star } = meta.hints;
    const hints = { ...meta.hints, ...this.done() };
    // Another tab may have used the star in this run since.
    return { ...meta, hints: star && star === this.run()?.seed ? { ...hints, star } : hints };
  }

  /** All rounds won so far, with those of the open run that the new one replaces. */
  private roundsWon(): number {
    const open = this.course.stored();
    const meta = this.readMeta();
    return (open ? applyRun(meta, open.seed, open.state, this.traits()) : meta).rounds;
  }

  /** Whether an open run is there now that is not the one of `asked`, or further. */
  private movedOn(asked: Session<PokerState> | null): boolean {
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
   * slot is the only place that still has its rounds, so it must not be overwritten.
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

  private moved(before: PokerState, { seed, state }: Session<PokerState>): void {
    if (before.phase !== 'play' || state.phase !== 'shop') return;
    this._paid.set({ seed, round: state.round, marks: state.money - before.money });
  }

  /** Record a run that is over, once. The daily one is paid first; free runs pay nothing. */
  private settle(run: Session<PokerState>): Payout | null {
    this.mend(run);
    if (this.readMeta().settled === run.seed) return null;
    const { quit, cleared } = run.state;
    const payout = run.day
      ? this.store.payDaily('poker', run.day, cleared, dailyCoins(cleared, quit))
      : null;
    this.readDaily();
    // What the browser refused to save is tried again, so the run must not count as recorded.
    if (payout?.unsaved) return payout;
    if (!quit) recordProgress({ kind: 'activity', what: 'poker' });
    this.record(run);
    return payout;
  }

  /**
   * Without the record of its day a run would earn nothing, and the day could be started twice. So
   * a day whose record is gone is booked again, and closed if its run is recorded (and paid) already.
   */
  private mend({ seed, day, state }: Session<PokerState>): void {
    if (!day) return;
    this.store.rebookDaily('poker', day);
    const { key, finished } = this.store.daily('poker');
    if (key === day && !finished && this.readMeta().settled === seed) {
      this.store.finishDaily('poker', state.cleared, day);
    }
    this.readDaily();
  }

  /**
   * Record an open run that is replaced. A daily one keeps its rounds as the result of the day, but
   * earns nothing. False = the browser refused, so the run must stay in its slot.
   */
  private seal(run: Session<PokerState>): boolean {
    this.mend(run);
    const { cleared } = run.state;
    const isSealed = this.store.sealDaily('poker', run.day, cleared, () => this.record(run));
    this.readDaily();
    return isSealed;
  }

  /**
   * What a run leaves behind, and the mark that ends all further tries. False when the browser
   * refused to save it: then the page must not show it as won either.
   */
  private record({ seed, state }: Session<PokerState>): boolean {
    const old = this.readMeta();
    if (old.settled === seed) return true;
    this.store.updateMeta('poker', EMPTY_META, asPokerMeta, (meta) =>
      applyRun(this.withDone(meta), seed, state, this.traits()),
    );
    // Read again, because only that tells whether it was saved.
    const next = this.readMeta();
    this._meta.set(next);
    if (next.settled !== seed) return false;
    const { deckId } = state;
    const open = openDecks(next.rounds);
    const stake = next.stake[deckId];
    const news: RunNews = {
      record: state.bestHand > old.bestHand,
      stake: stake > old.stake[deckId] && open.includes(deckId) ? stake : null,
      decks: open.filter((id) => !openDecks(old.rounds).includes(id)),
      charms: openCharms(next.rounds).filter((id) => !openCharms(old.rounds).includes(id)),
    };
    this._news.set({ seed, news });
    return true;
  }

  private readDaily(): void {
    this._daily.set(this.store.daily('poker'));
  }

  private readMeta(): PokerMeta {
    return this.store.meta('poker', EMPTY_META, asPokerMeta);
  }
}
