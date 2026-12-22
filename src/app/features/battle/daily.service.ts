import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SaveService } from '../../core/storage/save.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import {
  EMPTY_DAILY,
  asDailyRecord,
  currentStreak,
  dailyKey,
  dailyMatchup,
  playedOn,
  recordDailyResult,
  wonOn,
  type DailyMatchup,
  type DailyRecord,
} from '../../game/daily/daily';

const KEY = 'daily:record';
/** Day key of a first attempt that was started but has not reported a result yet. */
const PENDING_KEY = 'daily:pending';
/** Web Lock held by the tab whose counted attempt is running. */
const ATTEMPT_LOCK = 'pv-daily-attempt';
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

interface Attempt {
  readonly key: string;
  /** Another tab holds today's counted attempt. */
  foreign: boolean;
  /** Ends the Web Lock. */
  release?: () => void;
}

/** Web Locks, where the browser has them (and the page is a secure context). */
function webLocks(): LockManager | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.locks;
}

/**
 * State around the Daily Challenge: today's deterministic matchup, the
 * persisted streak record, and result reporting (first attempt of the day
 * counts; a counted win gets a celebratory toast).
 *
 * "Today" is computed when needed, not frozen at construction: it refreshes whenever the
 * tab becomes visible or focused again and whenever a daily battle starts, so a PWA left
 * open past UTC midnight plays (and records) the new day. A first attempt is marked as
 * pending the moment it starts; if it never reports back (the page was left or reloaded
 * mid-fight) it is counted as a loss — only one attempt per day counts. The running tab holds
 * a Web Lock meanwhile, so another tab neither settles that attempt nor counts its own.
 * Without the Web Locks API there is no way to tell, and a pending attempt is settled at once.
 */
@Injectable({ providedIn: 'root' })
export class DailyService {
  private readonly save = inject(SaveService);
  private readonly toast = inject(ToastService);

  private readonly record = signal<DailyRecord>(this.save.read(KEY, EMPTY_DAILY, asDailyRecord));
  private readonly day = signal(dailyKey());
  /** The running attempt (results are booked on its day, even past midnight). */
  private attempt: Attempt | null = null;
  /** The settling at startup, which holds the lock for a moment itself. */
  private settling: Promise<unknown> = Promise.resolve();

  /** Today's day key (UTC). */
  get today(): string {
    return this.day();
  }

  /**
   * Today's deterministic matchup — a pure read (Home shows it on every render). Starting the
   * daily battle is a separate, explicit {@link begin} call.
   */
  get matchup(): DailyMatchup {
    return dailyMatchup(this.day());
  }

  readonly streak = computed(() => currentStreak(this.record(), this.day()));
  readonly best = computed(() => this.record().best);
  readonly wins = computed(() => this.record().wins);
  readonly wonToday = computed(() => wonOn(this.record(), this.day()));
  readonly playedToday = computed(() => playedOn(this.record(), this.day()));

  constructor() {
    // A first attempt from an earlier visit that never reported back counts as a loss.
    this.settleIfFree();
    // Another tab booked a result: adopt it instead of overwriting it later.
    this.save.onExternalChange(KEY, () =>
      this.record.set(this.save.read(KEY, EMPTY_DAILY, asDailyRecord)),
    );
    if (typeof document === 'undefined') return;
    const refresh = () => this.refreshDay();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('focus', refresh);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('focus', refresh);
    });
  }

  /** Re-read the UTC day (midnight rollover). */
  refreshDay(): void {
    const key = dailyKey();
    if (key !== this.day()) this.day.set(key);
  }

  /**
   * A daily battle starts: refresh the day, settle an earlier abandoned attempt, and mark
   * this one pending when it is the day's first (counted) attempt. Resolves once it is known
   * whether another tab already holds that attempt.
   */
  begin(): Promise<void> {
    this.refreshDay();
    const attempt: Attempt = { key: this.day(), foreign: false };
    const previous = this.attempt;
    this.attempt = attempt;
    const locks = webLocks();
    if (!locks || previous?.release) {
      // No locks, or this tab still holds it from a fight that was left.
      attempt.release = previous?.release;
      this.markPending(attempt.key);
      return Promise.resolve();
    }
    return new Promise((ready) => {
      void this.settling
        .then(() =>
          locks.request(ATTEMPT_LOCK, { ifAvailable: true }, (lock) => {
            if (!lock) attempt.foreign = true;
            // Already finished or replaced: nothing to guard.
            if (!lock || this.attempt !== attempt) {
              ready();
              return undefined;
            }
            this.markPending(attempt.key);
            return new Promise<void>((release) => {
              attempt.release = release;
              ready();
            });
          }),
        )
        .catch(() => ready());
    });
  }

  /** The battle page was left mid-fight: the attempt stays pending, but any tab may settle it. */
  leave(): void {
    this.attempt?.release?.();
    if (this.attempt) this.attempt.release = undefined;
  }

  /** Fold a finished daily battle into the record (no-op on retries). */
  report(won: boolean): void {
    const attempt = this.attempt;
    this.attempt = null;
    // Another tab is playing today's counted attempt: this one was just for fun.
    if (attempt?.foreign) return;
    const key = attempt?.key ?? this.day();
    this.save.remove(PENDING_KEY);
    attempt?.release?.();
    const before = this.record();
    const after = recordDailyResult(before, key, won);
    this.refreshDay();
    if (after === before) return;
    this.record.set(after);
    this.save.write(KEY, after);
    if (won) {
      this.toast.show({
        title: `Daily Challenge complete — ${after.streak}-day streak!`,
        text:
          after.streak > 1
            ? `Best run: ${after.best} days. Come back tomorrow!`
            : 'Come back tomorrow to start a streak.',
        icon: 'flame',
        kind: 'achievement',
      });
    }
  }

  private markPending(key: string): void {
    this.settlePending();
    if (!playedOn(this.record(), key)) this.save.write(PENDING_KEY, key);
  }

  /** Settle a pending attempt, unless the tab playing it is still open. */
  private settleIfFree(): void {
    const locks = webLocks();
    if (!locks) {
      this.settlePending();
      return;
    }
    this.settling = locks
      .request(ATTEMPT_LOCK, { ifAvailable: true }, (lock) => {
        if (lock) this.settlePending();
      })
      .catch(() => undefined);
  }

  /** Count a started-but-unfinished first attempt as a loss on its own day. */
  private settlePending(): void {
    const pending = this.save.read<string | null>(PENDING_KEY, null, (v) =>
      typeof v === 'string' && DAY_KEY.test(v) ? v : null,
    );
    if (!pending) return;
    this.save.remove(PENDING_KEY);
    const before = this.record();
    const after = recordDailyResult(before, pending, false);
    if (after === before) return;
    this.record.set(after);
    this.save.write(KEY, after);
  }
}
