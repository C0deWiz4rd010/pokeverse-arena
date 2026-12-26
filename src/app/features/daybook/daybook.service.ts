/**
 * The session of the Daybook page: its data, its rules for the shared course of a run (which
 * books, saves and settles a page), and practice pages. Provided by the page.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { DexTextLang } from '../../core/api/dex-texts';
import { I18nService } from '../../core/i18n/i18n.service';
import { ModesStore } from '../../core/modes/modes.store';
import { createRunCourse, type Payout, type StartResult } from '../../core/modes/run-course';
import { recordProgress } from '../../core/progress/record';
import { dailyKey } from '../../game/daily/daily';
import { BRIDGE_PAR, linksUsed } from '../../game/modes/daybook/bridge';
import { buildPage } from '../../game/modes/daybook/generate';
import {
  EMPTY_META,
  applyPage,
  asDaybookMeta,
  currentStreak,
  type PageOutcome,
} from '../../game/modes/daybook/meta';
import { reduce } from '../../game/modes/daybook/reduce';
import { isFilled, pageCoins, pageScores, total } from '../../game/modes/daybook/score';
import { DAYBOOK_EPOCH, daybookSeed, freeSeed } from '../../game/modes/daybook/seed';
import { parseDaybookState } from '../../game/modes/daybook/state';
import type { DaybookAction, DaybookMeta, DaybookState } from '../../game/modes/daybook/types';
import { startSession, type Session } from '../../game/run/session';
import { DaybookAssets } from './daybook-assets';

export type {
  CourseNotice as DaybookNotice,
  Payout,
  StartResult,
} from '../../core/modes/run-course';

/** 'offline' = data is missing: nothing can start and no day is consumed. */
export type DaybookStatus = 'loading' | 'ready' | 'offline';

const VERSION = 1;

@Injectable()
export class DaybookService {
  private readonly store = inject(ModesStore);
  private readonly assets = inject(DaybookAssets);
  private readonly i18n = inject(I18nService);

  private readonly course = createRunCourse<DaybookState, DaybookAction>({
    mode: 'daybook',
    v: VERSION,
    settleLock: 'pv-daybook-settle',
    // A page without a day is a practice page, in memory only.
    free: false,
    parse: parseDaybookState,
    ready: () => this.assets.data() !== null,
    reduce: (state, action) => reduce(state, action, { traits: this.traits() }),
    isOver: isFilled,
    settle: (run) => this.settle(run),
    seal: (run) => this.seal(run),
    reread: () => this._meta.set(this.readMeta()),
  });

  /** UTC day; moves on with {@link refresh}. */
  readonly today = this.course.today;
  readonly practice = computed(() => this.course.practice() !== null);
  /** The stored daily run, whatever its day. */
  readonly run = this.course.run;
  /** The page on screen: the practice page, else the stored run. */
  readonly state = this.course.state;
  /** Coins of the stored run; never those of an older page another one has replaced. */
  readonly payout = this.course.payout;
  readonly notice = this.course.notice;

  private readonly _meta = signal<DaybookMeta>(this.readMeta());
  readonly meta = this._meta.asReadonly();
  readonly streak = computed(() => currentStreak(this._meta(), this.today()));
  /** Today's page in the archive, once filled. */
  readonly todayEntry = computed(
    () => this._meta().history.find((e) => e.day === this.today()) ?? null,
  );
  /** Day of an older page that is still unfinished. */
  readonly staleDay = computed(() => {
    const run = this.run();
    return run && run.day !== this.today() && !isFilled(run.state) ? run.state.date : null;
  });
  /** Puzzle (1–4) of today's running page. */
  readonly resumePuzzle = computed(() => {
    const run = this.run();
    return run && run.day === this.today() && run.state.screen !== 'result' && !this.todayEntry()
      ? run.state.step + 1
      : null;
  });

  private readonly _status = signal<DaybookStatus>('loading');
  readonly status = this._status.asReadonly();

  private readonly uiLang = computed<DexTextLang>(() => (this.i18n.isGerman() ? 'de' : 'en'));
  private readonly textLang = computed(() => this.state()?.dossier.textLang ?? this.uiLang());

  constructor() {
    effect(() => {
      this.uiLang();
      this.textLang();
      untracked(() => void this.load());
    });
  }

  /** Load (or retry) the data of the languages in use, and settle a page left unsettled. */
  async load(): Promise<void> {
    const data = await this.assets.load(this.uiLang(), this.textLang());
    this._status.set(data ? 'ready' : 'offline');
    if (data) await this.course.settleStored();
  }

  /** Read the saves again (another tab, a new day, coming back to the tab). */
  refresh(): void {
    this.course.refresh();
  }

  /**
   * Start today's page, or resume it. An unfinished older page is closed with its points first:
   * ask the player before calling this while {@link staleDay} is set.
   */
  start(): Promise<StartResult> {
    return this.course.startDaily(async (today) => {
      const lang = this.uiLang();
      const data = await this.assets.load(lang, lang);
      this._status.set(data ? 'ready' : 'offline');
      if (!data) return null;
      const seed = daybookSeed(today);
      return startSession('daybook', seed, () => buildPage(seed, today, data.traits, lang), {
        day: today,
        v: VERSION,
      });
    });
  }

  /** Continue the stored page, also an older one. */
  resume(): Promise<boolean> {
    return this.course.resume();
  }

  /**
   * A practice page in memory: a random one, or the page of a `day` from the release up to
   * yesterday. False when the day is not allowed or the data is missing. The day of an
   * unfinished page is not allowed: practising it would show the answers of a scored page.
   */
  async practise(day?: string): Promise<boolean> {
    const today = dailyKey();
    if (day !== undefined) {
      if (day < DAYBOOK_EPOCH || day >= today) return false;
      const stored = this.course.stored();
      if (stored?.state.date === day && !isFilled(stored.state)) return false;
    }
    const lang = this.uiLang();
    const data = await this.assets.load(lang, lang);
    if (!data) return false;
    const seed =
      day === undefined
        ? freeSeed(crypto.getRandomValues(new Uint32Array(1))[0]!)
        : daybookSeed(day);
    this.course.startPractice(
      startSession('daybook', seed, () => buildPage(seed, day ?? today, data.traits, lang), {
        v: VERSION,
      }),
    );
    return true;
  }

  leavePractice(): void {
    this.course.leavePractice();
  }

  /** Apply one action to the page on screen; the daily page is saved and, once filled, paid. */
  dispatch(action: DaybookAction): Promise<void> {
    return this.course.dispatch(action);
  }

  /** Archive a filled page and pay it, unless that has happened. */
  private settle({ state, day }: Session<DaybookState>): Payout | null {
    if (!day) return null;
    if (this.readMeta().history.some((e) => e.day === day && e.complete)) return null;
    // A run long since settled must not be counted again once the history has moved past it.
    if (state.screen === 'result' && this.store.daily('daybook').key !== day) return null;
    const scores = pageScores(state, this.traits());
    const points = total(scores);
    const isBooked = this.store.daily('daybook').key === day;
    const payout = isBooked ? this.store.payDaily('daybook', day, points, pageCoins(points)) : null;
    // What the browser refused to save is tried again, so the page must not be archived as filled.
    if (payout?.unsaved) return payout;
    // Counts for the day it was finished, also when the page is an older one.
    if (payout) recordProgress({ kind: 'activity', what: 'daybook' });
    const { bridge } = state;
    this.archive({
      day,
      scores,
      complete: true,
      shortBridge: bridge.status === 'solved' && linksUsed(bridge.path) === BRIDGE_PAR,
    });
    return payout;
  }

  /** An unfinished older page: its points go to the archive, without coins or streak. */
  private seal({ state, day = state.date }: Session<DaybookState>): void {
    const scores = pageScores(state, this.traits());
    this.archive({ day, scores, complete: false });
    this.store.finishDaily('daybook', total(scores), day);
  }

  private archive(page: PageOutcome): void {
    this._meta.set(
      this.store.updateMeta('daybook', EMPTY_META, asDaybookMeta, (m) => applyPage(m, page)),
    );
  }

  private readMeta(): DaybookMeta {
    return this.store.meta('daybook', EMPTY_META, asDaybookMeta);
  }

  /** The course asks for them only while the data is ready. */
  private traits() {
    return this.assets.data()!.traits;
  }
}
