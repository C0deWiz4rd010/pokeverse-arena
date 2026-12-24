/**
 * The session of the Daybook page: booking, saving after every action, the one settlement of a
 * filled page, other tabs, and practice pages (memory only). Provided by the page.
 */
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { DexTextLang } from '../../core/api/dex-texts';
import { I18nService } from '../../core/i18n/i18n.service';
import { ModesStore } from '../../core/modes/modes.store';
import { recordProgress } from '../../core/progress/record';
import { dailyKey } from '../../game/daily/daily';
import { BRIDGE_PAR, linksUsed } from '../../game/modes/daybook/bridge';
import { buildPage } from '../../game/modes/daybook/generate';
import { EMPTY_META, applyPage, asDaybookMeta, currentStreak } from '../../game/modes/daybook/meta';
import { reduce } from '../../game/modes/daybook/reduce';
import { isFilled, pageCoins, pageScores, total } from '../../game/modes/daybook/score';
import { DAYBOOK_EPOCH, daybookSeed, freeSeed } from '../../game/modes/daybook/seed';
import { parseDaybookState } from '../../game/modes/daybook/state';
import type { DaybookAction, DaybookMeta, DaybookState } from '../../game/modes/daybook/types';
import { startSession, step, type Session } from '../../game/run/session';
import { DaybookAssets } from './daybook-assets';

/** 'offline' = data is missing: nothing can start and no day is consumed. */
export type DaybookStatus = 'loading' | 'ready' | 'offline';
export type StartResult = 'started' | 'offline' | 'blocked';

/** Coins of the page just filled: `granted` is less than `due` when the daily cap cut it. */
export interface Payout {
  readonly day: string;
  readonly granted: number;
  readonly due: number;
}

export interface DaybookNotice {
  /** Grows with every notice, so the same one can be announced again. */
  readonly n: number;
  /** 'synced' = another tab moved on; 'unsaved' = the browser refused to save. */
  readonly kind: 'synced' | 'unsaved';
}

const VERSION = 1;
const SETTLE_LOCK = 'pv-daybook-settle';

@Injectable()
export class DaybookService {
  private readonly store = inject(ModesStore);
  private readonly assets = inject(DaybookAssets);
  private readonly i18n = inject(I18nService);

  /** UTC day; moves on with {@link refresh}. */
  private readonly _today = signal(dailyKey());
  readonly today = this._today.asReadonly();

  private readonly _run = signal<Session<DaybookState> | null>(this.read());
  private readonly _practice = signal<Session<DaybookState> | null>(null);
  readonly practice = computed(() => this._practice() !== null);
  /** The stored daily run, whatever its day. */
  readonly run = this._run.asReadonly();
  /** The page on screen: the practice page, else the stored run. */
  readonly state = computed(() => (this._practice() ?? this._run())?.state ?? null);

  private readonly _meta = signal<DaybookMeta>(this.readMeta());
  readonly meta = this._meta.asReadonly();
  readonly streak = computed(() => currentStreak(this._meta(), this._today()));
  /** Today's page in the archive, once filled. */
  readonly todayEntry = computed(
    () => this._meta().history.find((e) => e.day === this._today()) ?? null,
  );
  /** Day of an older page that is still unfinished. */
  readonly staleDay = computed(() => {
    const run = this._run();
    return run && run.day !== this._today() && !isFilled(run.state) ? run.state.date : null;
  });
  /** Puzzle (1–4) of today's running page. */
  readonly resumePuzzle = computed(() => {
    const run = this._run();
    return run && run.day === this._today() && run.state.screen !== 'result' && !this.todayEntry()
      ? run.state.step + 1
      : null;
  });

  private readonly _status = signal<DaybookStatus>('loading');
  readonly status = this._status.asReadonly();
  private readonly _payout = signal<Payout | null>(null);
  /** Coins of the stored run; never those of an older page another one has replaced. */
  readonly payout = computed(() => {
    const payout = this._payout();
    return payout?.day === this._run()?.day ? payout : null;
  });
  private readonly _notice = signal<DaybookNotice | null>(null);
  readonly notice = this._notice.asReadonly();

  private readonly uiLang = computed<DexTextLang>(() => (this.i18n.isGerman() ? 'de' : 'en'));
  private readonly textLang = computed(
    () => (this._practice() ?? this._run())?.state.dossier.textLang ?? this.uiLang(),
  );
  private starting = false;

  constructor() {
    this.store.subscribe(() => this.refresh(), inject(DestroyRef));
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
    const run = this._run();
    if (data && run) await this.settle(run);
  }

  /** Read the saves again (another tab, a new day, coming back to the tab). */
  refresh(): void {
    this._today.set(dailyKey());
    this._meta.set(this.readMeta());
    const own = this._run();
    const stored = this.read();
    if (!own || !stored || isNewer(stored, own)) {
      this._run.set(stored);
      if (own && !this._practice()) this.say('synced');
    }
  }

  /**
   * Start today's page, or resume it. An unfinished older page is closed with its points first:
   * ask the player before calling this while {@link staleDay} is set.
   */
  async start(): Promise<StartResult> {
    if (this.starting) return 'blocked';
    this.starting = true;
    try {
      return await this.book();
    } finally {
      this.starting = false;
    }
  }

  private async book(): Promise<StartResult> {
    this.leavePractice();
    const today = dailyKey();
    this._today.set(today);
    if (this.adoptStored(today)) return 'started';

    const lang = this.uiLang();
    const data = await this.assets.load(lang, lang);
    if (!data) {
      this._status.set('offline');
      return 'offline';
    }
    this._status.set('ready');
    // Build before anything is consumed.
    const seed = daybookSeed(today);
    const session = startSession('daybook', seed, () => buildPage(seed, today, data.traits, lang), {
      day: today,
      v: VERSION,
    });

    const old = this.read();
    if (old) {
      if (isFilled(old.state)) await this.settle(old);
      else this.seal(old);
    }
    // A booked day without a run (closed between the two writes) is rebuilt, not booked again.
    const record = this.store.daily('daybook');
    const booked =
      (record.key === today && !record.finished) || (await this.store.beginDaily('daybook'));
    // Another tab may have saved its page while we waited.
    if (this.adoptStored(today)) return 'started';
    if (!booked || !this.store.saveRun(session)) return 'blocked';
    this._payout.set(null);
    this._run.set(session);
    return 'started';
  }

  private adoptStored(today: string): boolean {
    const stored = this.read();
    if (stored?.day !== today) return false;
    this._run.set(stored);
    void this.settle(stored);
    return true;
  }

  /** Continue the stored page, also an older one. */
  async resume(): Promise<boolean> {
    this.leavePractice();
    const stored = this.read();
    this._run.set(stored);
    if (stored) await this.settle(stored);
    return stored !== null;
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
      const stored = this.read();
      if (stored?.state.date === day && !isFilled(stored.state)) return false;
    }
    const lang = this.uiLang();
    const data = await this.assets.load(lang, lang);
    if (!data) return false;
    const seed =
      day === undefined
        ? freeSeed(crypto.getRandomValues(new Uint32Array(1))[0]!)
        : daybookSeed(day);
    this._practice.set(
      startSession('daybook', seed, () => buildPage(seed, day ?? today, data.traits, lang), {
        v: VERSION,
      }),
    );
    return true;
  }

  leavePractice(): void {
    this._practice.set(null);
  }

  /** Apply one action to the page on screen; the daily page is saved and, once filled, paid. */
  async dispatch(action: DaybookAction): Promise<void> {
    const data = this.assets.data();
    if (!data) return;
    const ctx = { traits: data.traits };
    const practice = this._practice();
    if (practice) {
      const next = step(practice, (s) => reduce(s, action, ctx));
      if (next.state !== practice.state) this._practice.set(next);
      return;
    }
    const own = this._run();
    if (!own) return;
    const stored = this.read();
    if (!stored || isNewer(stored, own)) {
      this._run.set(stored);
      this._meta.set(this.readMeta());
      this.say('synced');
      return;
    }
    const next = step(own, (s) => reduce(s, action, ctx));
    if (next.state === own.state) return;
    this._run.set(next);
    if (!this.store.saveRun(next)) this.say('unsaved');
    await this.settle(next);
  }

  /** Record a filled page and pay it, exactly once. Safe to call again at any time. */
  private async settle(run: Session<DaybookState>): Promise<void> {
    const { state, day } = run;
    const data = this.assets.data();
    if (!data || !day || !isFilled(state)) return;
    const pay = () => {
      const meta = this.readMeta();
      if (meta.history.some((e) => e.day === day && e.complete)) return;
      // A run long since settled must not be counted again once the history has moved past it.
      if (state.screen === 'result' && this.store.daily('daybook').key !== day) return;
      const scores = pageScores(state, data.traits);
      const points = total(scores);
      if (this.store.finishDaily('daybook', points, day)) {
        const due = pageCoins(points);
        this._payout.set({ day, due, granted: this.store.award('daybook', due) });
        // Counts for the day it was finished, also when the page is an older one.
        recordProgress({ kind: 'activity', what: 'daybook' });
      }
      const { bridge } = state;
      this._meta.set(
        this.store.updateMeta('daybook', EMPTY_META, asDaybookMeta, (m) =>
          applyPage(m, {
            day,
            scores,
            complete: true,
            shortBridge: bridge.status === 'solved' && linksUsed(bridge.path) === BRIDGE_PAR,
          }),
        ),
      );
    };
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks) return pay();
    try {
      await locks.request(SETTLE_LOCK, pay);
    } catch {
      // Locks refused (sandboxed frame): the checks inside still hold.
      pay();
    }
  }

  /** Close an unfinished older page: its points go to the archive, without coins or streak. */
  private seal(run: Session<DaybookState>): void {
    const data = this.assets.data()!;
    const day = run.day ?? run.state.date;
    const scores = pageScores(run.state, data.traits);
    this._meta.set(
      this.store.updateMeta('daybook', EMPTY_META, asDaybookMeta, (m) =>
        applyPage(m, { day, scores, complete: false }),
      ),
    );
    this.store.finishDaily('daybook', total(scores), day);
    this.store.clearRun('daybook');
    this._run.set(null);
  }

  private read(): Session<DaybookState> | null {
    const run = this.store.run('daybook', VERSION, parseDaybookState);
    return run?.day ? run : null;
  }

  private readMeta(): DaybookMeta {
    return this.store.meta('daybook', EMPTY_META, asDaybookMeta);
  }

  private say(kind: DaybookNotice['kind']): void {
    this._notice.update((old) => ({ n: (old?.n ?? 0) + 1, kind }));
  }
}

/** The stored run has moved on: another day's page, or more actions than ours. */
const isNewer = (stored: Session<DaybookState>, own: Session<DaybookState>): boolean =>
  stored.day !== own.day || stored.state.rev > own.state.rev;
