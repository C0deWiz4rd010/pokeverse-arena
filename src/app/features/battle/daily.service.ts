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
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * State around the Daily Challenge: today's deterministic matchup, the
 * persisted streak record, and result reporting (first attempt of the day
 * counts; a counted win gets a celebratory toast).
 *
 * "Today" is computed when needed, not frozen at construction: it refreshes whenever the
 * tab becomes visible or focused again and whenever a daily battle starts, so a PWA left
 * open past UTC midnight plays (and records) the new day. A first attempt is marked as
 * pending the moment it starts; if it never reports back (the page was left or reloaded
 * mid-fight) it is counted as a loss — only one attempt per day counts.
 */
@Injectable({ providedIn: 'root' })
export class DailyService {
  private readonly save = inject(SaveService);
  private readonly toast = inject(ToastService);

  private readonly record = signal<DailyRecord>(this.save.read(KEY, EMPTY_DAILY, asDailyRecord));
  private readonly day = signal(dailyKey());
  /** Day the running attempt belongs to (results are booked there, even past midnight). */
  private attemptKey: string | null = null;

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
    this.settlePending();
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
   * this one pending when it is the day's first (counted) attempt.
   */
  begin(): void {
    this.refreshDay();
    this.settlePending();
    const key = this.day();
    this.attemptKey = key;
    if (!playedOn(this.record(), key)) this.save.write(PENDING_KEY, key);
  }

  /** Fold a finished daily battle into the record (no-op on retries). */
  report(won: boolean): void {
    const key = this.attemptKey ?? this.day();
    this.attemptKey = null;
    this.save.remove(PENDING_KEY);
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
