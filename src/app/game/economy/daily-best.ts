/**
 * "Each day, the best result in each game counts" — pure. A better result later that day pays
 * only what is missing, a worse one pays nothing, so repeating a cheap run earns nothing.
 */
import { asArrayOf, asCount, asString, isRecord, type Guard } from '../../core/storage/guards';
import { isSameLedgerDay } from '../modes/rewards';

/** Storage key of the day ledger. */
export const DAY_PAY_KEY = 'wallet:day';

export interface DayPay {
  /** Latest UTC day that paid. */
  readonly day: string | null;
  /** Best amount paid on that day, per game id. */
  readonly paid: Readonly<Record<string, number>>;
}

export interface DayPayout {
  readonly state: DayPay;
  readonly granted: number;
}

export const EMPTY_DAY_PAY: DayPay = { day: null, paid: {} };

/** Far more ids than the app has; keeps a crafted save small. */
const MAX_IDS = 50;

const asPaidEntry: Guard<[string, number]> = (v) => {
  if (!Array.isArray(v)) return undefined;
  const id = asString(40)(v[0]);
  const amount = asCount(v[1]);
  return id === undefined || amount === undefined ? undefined : [id, amount];
};

/** Shape guard for the stored ledger; a damaged field keeps the rest. */
export const asDayPay: Guard<DayPay> = (v) => {
  if (!isRecord(v)) return undefined;
  const day = v['day'];
  const paid = isRecord(v['paid']) ? Object.entries(v['paid']) : [];
  return {
    day: typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    paid: Object.fromEntries(asArrayOf(asPaidEntry, MAX_IDS)(paid) ?? []),
  };
};

/** The best amount `id` was already paid on `day`. */
export function paidOn(state: DayPay, id: string, day: string): number {
  if (!isSameLedgerDay(state.day, day)) return 0;
  return Object.hasOwn(state.paid, id) ? state.paid[id]! : 0;
}

/** Book the result `amount` of game `id` on `day`; `granted` is what it adds to the day's best. */
export function payBest(state: DayPay, id: string, amount: number, day: string): DayPayout {
  const want = Number.isFinite(amount) ? Math.floor(amount) : 0;
  const granted = Math.max(0, want - paidOn(state, id, day));
  if (!granted) return { state, granted: 0 };
  // A clock set back a little stays on the later day instead of opening a new one.
  const sameDay = isSameLedgerDay(state.day, day);
  return {
    granted,
    state: {
      day: sameDay ? state.day : day,
      paid: { ...(sameDay ? state.paid : {}), [id]: want },
    },
  };
}
