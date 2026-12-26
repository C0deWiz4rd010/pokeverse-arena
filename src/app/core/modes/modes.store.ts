import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { MODE_IDS, type ModeId } from '../../game/modes/mode-ids';
import {
  EMPTY_LEDGER,
  MODES_COINS_KEY,
  asLedger,
  award,
  milestone,
  type CoinLedger,
  type Payout,
} from '../../game/modes/rewards';
import { dailyKey } from '../../game/daily/daily';
import {
  EMPTY_DAILY_RUN,
  canStartDailyRun,
  finishDailyRun,
  parseDailyRun,
  startDailyRun,
  type DailyRunRecord,
} from '../../game/run/daily-run';
import { parseSession, type Session } from '../../game/run/session';
import { isRecord, type Guard } from '../storage/guards';
import { SaveService } from '../storage/save.service';

type Slot = 'run' | 'meta' | 'daily';
const SLOTS: readonly Slot[] = ['run', 'meta', 'daily'];

const keyOf = (mode: ModeId, slot: Slot) => `modes:${mode}:${slot}`;
const asDaily: Guard<DailyRunRecord> = (v) => (isRecord(v) ? parseDailyRun(v) : undefined);

/**
 * Persistence of the E modes. Nothing but the coin balance is cached: every change reads the
 * stored value first, so two tabs never lose each other's progress. Only lazy mode pages use
 * it, which keeps it out of the startup bundle.
 */
@Injectable({ providedIn: 'root' })
export class ModesStore {
  private readonly save = inject(SaveService);
  private readonly listeners = new Set<() => void>();

  private readonly _coins = signal(this.ledger().total);
  /** Coins the modes have paid out so far. */
  readonly coins = this._coins.asReadonly();

  constructor() {
    const keys = [MODES_COINS_KEY, ...MODE_IDS.flatMap((m) => SLOTS.map((s) => keyOf(m, s)))];
    for (const key of keys) {
      this.save.onExternalChange(key, () => {
        if (key === MODES_COINS_KEY) this._coins.set(this.ledger().total);
        for (const listener of [...this.listeners]) listener();
      });
    }
  }

  /** Call `listener` when another tab changes anything of the modes; re-read what you show. */
  subscribe(listener: () => void, destroyRef?: DestroyRef): () => void {
    this.listeners.add(listener);
    const off = () => void this.listeners.delete(listener);
    destroyRef?.onDestroy(off);
    return off;
  }

  /** The saved run of `mode`, or null when there is none that can be resumed. */
  run<S>(mode: ModeId, v: number, state: (raw: unknown) => S | null): Session<S> | null {
    return this.save.read<Session<S> | null>(
      keyOf(mode, 'run'),
      null,
      (raw) => parseSession(raw, mode, v, state) ?? undefined,
    );
  }

  /** Save after every action. */
  saveRun<S>(session: Session<S>): boolean {
    return this.save.write(keyOf(session.mode, 'run'), session);
  }

  clearRun(mode: ModeId): void {
    this.save.remove(keyOf(mode, 'run'));
  }

  meta<M>(mode: ModeId, fallback: M, guard: Guard<M>): M {
    return this.save.read(keyOf(mode, 'meta'), fallback, guard);
  }

  /** Change the stored meta progress (`change` gets the latest value, also another tab's). */
  updateMeta<M>(mode: ModeId, fallback: M, guard: Guard<M>, change: (meta: M) => M): M {
    const next = change(this.meta(mode, fallback, guard));
    this.save.write(keyOf(mode, 'meta'), next);
    return next;
  }

  daily(mode: ModeId): DailyRunRecord {
    return this.save.read(keyOf(mode, 'daily'), EMPTY_DAILY_RUN, asDaily);
  }

  /**
   * Book today's one scored attempt. False when another tab or an earlier run already took it
   * (or it cannot be saved). Booking consumes the attempt, also when the run is abandoned.
   */
  async beginDaily(mode: ModeId): Promise<boolean> {
    const book = () => {
      const today = dailyKey();
      const record = this.daily(mode);
      if (!canStartDailyRun(record, today)) return false;
      return this.save.write(keyOf(mode, 'daily'), startDailyRun(record, today));
    };
    const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
    if (!locks) return book();
    try {
      return await locks.request(`pv-modes-daily:${mode}`, { ifAvailable: true }, (lock) =>
        lock ? book() : false,
      );
    } catch {
      // Locks refused (sandboxed frame): the stored record still guards the attempt.
      return book();
    }
  }

  /**
   * Book the `day` of a saved run again when its record got lost or damaged: the run proves that
   * the attempt was made. Nothing happens when that day or a later one is booked.
   */
  rebookDaily(mode: ModeId, day: string): void {
    const record = this.daily(mode);
    if (record.key !== null && record.key >= day) return;
    this.save.write(keyOf(mode, 'daily'), startDailyRun(record, day));
  }

  /**
   * Store the result of the booked attempt; pass the run's `day` so that a run left over from
   * yesterday cannot finish today's attempt. True only for the first finish of an attempt —
   * the one moment its coins may be awarded.
   */
  finishDaily(mode: ModeId, result: number, day?: string): boolean {
    const record = this.daily(mode);
    const key = day ?? record.key;
    if (key === null || record.key !== key) return false;
    const written = this.save.write(keyOf(mode, 'daily'), finishDailyRun(record, key, result));
    return written && !record.finished;
  }

  /** Pay a daily reward; returns the coins actually granted under the daily cap. */
  award(mode: ModeId, amount: number): number {
    // `mode` names the payer for callers and specs; the cap is shared by all of them.
    void mode;
    return this.pay((ledger) => award(ledger, amount, dailyKey()));
  }

  /** Pay a one-time milestone (ids are global, so prefix them with the mode). */
  milestone(id: string, amount: number): number {
    return this.pay((ledger) => milestone(ledger, id, amount, dailyKey()));
  }

  private pay(payout: (ledger: CoinLedger) => Payout): number {
    const { ledger, granted } = payout(this.ledger());
    if (!granted || !this.save.write(MODES_COINS_KEY, ledger)) return 0;
    this._coins.set(ledger.total);
    return granted;
  }

  private ledger(): CoinLedger {
    return this.save.read(MODES_COINS_KEY, EMPTY_LEDGER, asLedger);
  }
}
