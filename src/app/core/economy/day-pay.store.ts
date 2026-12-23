import { Injectable, inject } from '@angular/core';
import { dailyKey } from '../../game/daily/daily';
import {
  DAY_PAY_KEY,
  EMPTY_DAY_PAY,
  asDayPay,
  paidOn,
  payBest,
  type DayPay,
} from '../../game/economy/daily-best';
import { SaveService } from '../storage/save.service';

/** The stored day ledger behind "the best result of the day counts" (see `daily-best.ts`). */
@Injectable({ providedIn: 'root' })
export class DayPayStore {
  private readonly save = inject(SaveService);
  /** The newer state in memory while our last write did not get through. */
  private unsaved: DayPay | null = null;

  /**
   * Book `amount` as a result of game `id` today and return the coins to pay. Call it before
   * paying: a crash in between can lose one payout, but never pays twice.
   */
  claim(id: string, amount: number): number {
    const { state, granted } = payBest(this.latest(), id, amount, dailyKey());
    if (granted) this.unsaved = this.save.write(DAY_PAY_KEY, state) ? null : state;
    return granted;
  }

  /** The best result of game `id` paid today. */
  paidToday(id: string): number {
    return paidOn(this.latest(), id, dailyKey());
  }

  /** Read from storage every time: another tab may have been paid since. */
  private latest(): DayPay {
    return this.unsaved ?? this.save.read(DAY_PAY_KEY, EMPTY_DAY_PAY, asDayPay);
  }
}
