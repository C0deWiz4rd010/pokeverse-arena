import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { MODE_IDS, type ModeId } from '../../game/modes/mode-ids';
import {
  DAILY_COIN_CAP,
  EMPTY_LEDGER,
  MODES_COINS_KEY,
  asLedger,
  award,
  milestone,
  type CoinLedger,
  type Payout as Award,
} from '../../game/modes/rewards';
import { dailyKey } from '../../game/daily/day-key';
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
import type { Payout } from './payout';

/**
 * Where a mode keeps an open run. Most have one place for all of them; one whose Daily Run lies beside
 * the free run keeps it in `dayrun`.
 */
export type RunSlot = 'run' | 'dayrun';
type Slot = RunSlot | 'meta' | 'daily';
const SLOTS: readonly Slot[] = ['run', 'dayrun', 'meta', 'daily'];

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
  run<S>(
    mode: ModeId,
    v: number,
    state: (raw: unknown) => S | null,
    slot: RunSlot = 'run',
  ): Session<S> | null {
    return this.save.read<Session<S> | null>(
      keyOf(mode, slot),
      null,
      (raw) => parseSession(raw, mode, v, state) ?? undefined,
    );
  }

  /** Save after every action. */
  saveRun<S>(session: Session<S>, slot: RunSlot = 'run'): boolean {
    return this.save.write(keyOf(session.mode, slot), session);
  }

  clearRun(mode: ModeId, slot: RunSlot = 'run'): void {
    this.save.remove(keyOf(mode, slot));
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

  /** Nothing can be earned for `day` any more: it is finished, or a later one is booked. */
  isDayOver(mode: ModeId, day: string): boolean {
    const { key, finished } = this.daily(mode);
    return key !== null && (key > day || (key === day && finished));
  }

  /**
   * Finish `day` with its result and pay `due` coins for it. The day comes first, so a tab that dies
   * in between can lose the coins but never pays twice. When the browser refuses one of the two, the
   * day stays open and the payout is `unsaved`: the run may not count as recorded then, and is
   * settled again later. Null = the day was over before.
   */
  payDaily(mode: ModeId, day: string, result: number, due: number): Payout | null {
    const before = this.daily(mode);
    const unsaved: Payout = { day, due, granted: 0, unsaved: true };
    if (!this.finishDaily(mode, result, day)) return this.isDayOver(mode, day) ? null : unsaved;
    const granted = this.pay((ledger) => award(ledger, due, dailyKey()));
    if (granted !== null) return { day, due, granted };
    this.save.write(keyOf(mode, 'daily'), before);
    return unsaved;
  }

  /**
   * Close `day` with the `result` of its open run, unpaid, before anything else of that run goes: a
   * day left open would be a second try. Returns how to open it again for when the run has to stay
   * after all; null = the browser refused, so the run must stay.
   */
  closeDaily(mode: ModeId, day: string, result: number): (() => void) | null {
    const before = this.daily(mode);
    const isFirst = this.finishDaily(mode, result, day);
    if (!this.isDayOver(mode, day)) return null;
    return () => {
      if (isFirst) this.save.write(keyOf(mode, 'daily'), before);
    };
  }

  /**
   * Give up the open run of `day`, or a free one without a day: its result closes the day, unpaid,
   * and `record` notes what else it leaves (false = the browser refused). Both or neither: a run that
   * stays has to be paid at its end, and one that goes may not leave its day open for a second try.
   * False = neither, so the run must stay.
   */
  sealDaily(mode: ModeId, day: string | undefined, result: number, record: () => boolean): boolean {
    if (day === undefined) return record();
    const reopen = this.closeDaily(mode, day, result);
    if (!reopen) return false;
    if (record()) return true;
    reopen();
    return false;
  }

  /** Pay a daily reward; returns the coins actually granted under the daily cap. */
  award(mode: ModeId, amount: number): number {
    // `mode` names the payer for callers and specs; the cap is shared by all of them.
    void mode;
    return this.pay((ledger) => award(ledger, amount, dailyKey())) ?? 0;
  }

  /** Coins that all modes together can still pay today. */
  coinsLeft(): number {
    return award(this.ledger(), DAILY_COIN_CAP, dailyKey()).granted;
  }

  /** Pay a one-time milestone (ids are global, so prefix them with the mode). */
  milestone(id: string, amount: number): number {
    return this.pay((ledger) => milestone(ledger, id, amount, dailyKey())) ?? 0;
  }

  /**
   * The same for a page that says what came of it: `due` is what was still owed. Null = all of it was
   * paid before.
   */
  payMilestone(id: string, amount: number): Payout | null {
    const { milestones } = this.ledger();
    const due = amount - (Object.hasOwn(milestones, id) ? milestones[id]! : 0);
    if (due <= 0) return null;
    const day = dailyKey();
    const granted = this.pay((ledger) => milestone(ledger, id, amount, day));
    return granted === null ? { day, due, granted: 0, unsaved: true } : { day, due, granted };
  }

  /** The coins granted, 0 when the cap is reached; null = the browser refused to save them. */
  private pay(payout: (ledger: CoinLedger) => Award): number | null {
    const { ledger, granted } = payout(this.ledger());
    if (!granted) return 0;
    if (!this.save.write(MODES_COINS_KEY, ledger)) return null;
    this._coins.set(ledger.total);
    return granted;
  }

  private ledger(): CoinLedger {
    return this.save.read(MODES_COINS_KEY, EMPTY_LEDGER, asLedger);
  }
}
