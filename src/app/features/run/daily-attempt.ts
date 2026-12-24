import { computed, signal, type WritableSignal } from '@angular/core';
import type { KeyValueStore } from '../../core/storage/envelope-store';
import {
  EMPTY_DAILY_RUN,
  canStartDailyRun,
  finishDailyRun,
  parseDailyRun,
  startDailyRun,
  type DailyRunRecord,
} from '../../game/run/daily-run';
import type { DailyService } from '../battle/daily.service';

/**
 * The stored record of a mode's daily run (Ascension Spire, Odyssey) with its one counted attempt
 * per day. When that attempt is booked stays with each mode.
 */
export class DailyAttempt {
  /** Today's attempt, best and streak. */
  readonly record: WritableSignal<DailyRunRecord>;
  /** Today's attempt is still open; follows `clock.today` past UTC midnight. */
  readonly available = computed(() => this.canStart(this.clock.today));

  constructor(
    private readonly save: KeyValueStore,
    private readonly key: string,
    private readonly clock: Pick<DailyService, 'today'>,
  ) {
    this.record = signal(save.read(key, EMPTY_DAILY_RUN, parseDailyRun));
  }

  canStart(day: string): boolean {
    return canStartDailyRun(this.record(), day);
  }

  /** Book the attempt of `day`. */
  start(day: string): void {
    this.store(startDailyRun(this.record(), day));
  }

  /** The attempt booked on `day` is over. */
  finish(day: string, result: number): void {
    this.store(finishDailyRun(this.record(), day, result));
  }

  private store(record: DailyRunRecord): void {
    this.record.set(record);
    this.save.write(this.key, record);
  }
}
