/**
 * The session of the Dex Poker page: its rules for the shared course of a run, and what a run
 * leaves behind (rounds won, best hand, combo book). Provided by the page. Pages that only link to
 * Dex Poker read `peekPoker` of game/modes/poker/meta instead. Free runs only, until step E3-4a.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type StartResult } from '../../core/modes/run-course';
import { openCharms } from '../../game/modes/poker/charms';
import { openDecks } from '../../game/modes/poker/decks';
import { EMPTY_META, applyRun, asPokerMeta, learn } from '../../game/modes/poker/meta';
import { reduce, startPoker } from '../../game/modes/poker/reduce';
import { parsePokerState } from '../../game/modes/poker/state';
import type {
  CharmId,
  DeckId,
  PokerAction,
  PokerHints,
  PokerMeta,
  PokerState,
} from '../../game/modes/poker/types';
import { startSession, type Session } from '../../game/run/session';
import { PokerAssets } from './poker-assets';

/** What the end of a run brought; gone after a reload. */
export interface RunNews {
  /** The best hand of all runs. */
  readonly record: boolean;
  /** Opened by the rounds won. */
  readonly decks: readonly DeckId[];
  readonly charms: readonly CharmId[];
}

const NO_NEWS: RunNews = { record: false, decks: [], charms: [] };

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
    settle: (run) => {
      this.record(run);
      return null;
    },
    seal: (run) => this.record(run),
    moved: (before, after) => this.moved(before, after),
    reread: () => this._meta.set(this.readMeta()),
  });

  readonly run = this.course.run;
  readonly state = this.course.state;
  readonly notice = this.course.notice;

  private readonly _meta = signal<PokerMeta>(this.readMeta());
  /** Hints done on this page. The browser may refuse to save them, and they stay done all the same. */
  private readonly done = signal<Partial<PokerHints>>({});
  readonly meta = computed<PokerMeta>(() => this.withDone(this._meta()));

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
    if (await this.assets.load()) await this.course.settleStored();
  }

  /** Read the saves again (another tab, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
  }

  /**
   * A new free run. Ask the player first while {@link open} has one: it ends. 'blocked' also when
   * that run has moved on since, or when it or a finished one cannot be recorded now.
   */
  async start(deckId: DeckId): Promise<StartResult> {
    // The course compares from its own start on, but the player was asked before the loading.
    const asked = this.run();
    if (!(await this.assets.load())) return 'offline';
    if (!(await this.isRecorded())) return 'blocked';
    if (this.movedOn(asked)) {
      this.refresh();
      return 'blocked';
    }
    const seed = freeSeed();
    const pool = this.roundsWon();
    return this.course.startFree(
      startSession('poker', seed, () => startPoker(seed, deckId, 1, pool)),
    );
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

  /**
   * Record a run that is over or was replaced, once; free runs pay nothing. False when the browser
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
    const news: RunNews = {
      record: state.bestHand > old.bestHand,
      decks: openDecks(next.rounds).filter((id) => !openDecks(old.rounds).includes(id)),
      charms: openCharms(next.rounds).filter((id) => !openCharms(old.rounds).includes(id)),
    };
    this._news.set({ seed, news });
    return true;
  }

  private readMeta(): PokerMeta {
    return this.store.meta('poker', EMPTY_META, asPokerMeta);
  }
}
