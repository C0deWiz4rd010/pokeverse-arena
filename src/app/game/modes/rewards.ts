/**
 * Coin rewards of the E modes — pure. Coins come only from the first daily attempt and from
 * one-time milestones (free runs never pay; that is the caller's job), capped per UTC day over
 * all modes together so no combination of modes can be farmed.
 */
import { asCount, isRecord, type Guard } from '../../core/storage/guards';

/** Most coins all modes together pay out per day. */
export const DAILY_COIN_CAP = 150;
/** Storage key of the ledger. */
export const MODES_COINS_KEY = 'modes:coins';

export interface CoinLedger {
  /** Coins ever paid out — the wallet's `modes` source. */
  readonly total: number;
  /** Latest UTC day that paid out. */
  readonly day: string | null;
  /** Coins paid out on `day`. */
  readonly today: number;
  /** Coins already paid per milestone id (less than its worth while the cap cut it off). */
  readonly milestones: Readonly<Record<string, number>>;
}

export interface Payout {
  readonly ledger: CoinLedger;
  readonly granted: number;
}

export const EMPTY_LEDGER: CoinLedger = { total: 0, day: null, today: 0, milestones: {} };

/** Shape guard for the stored ledger; a damaged field keeps the rest. */
export const asLedger: Guard<CoinLedger> = (v) => {
  if (!isRecord(v)) return undefined;
  const day = v['day'];
  const paid = isRecord(v['milestones']) ? Object.entries(v['milestones']) : [];
  return {
    total: asCount(v['total']) ?? 0,
    day: typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null,
    today: asCount(v['today']) ?? 0,
    milestones: Object.fromEntries(
      paid.filter((e): e is [string, number] => asCount(e[1]) !== undefined),
    ),
  };
};

/** How far the clock may be set back and still share the latest day's cap. */
const SETBACK_MS = 2 * 86_400_000;

/** True when `day` belongs to the ledger day `latest` (same day, or the clock was set back up to 2 days). */
export function isSameLedgerDay(latest: string | null, day: string): boolean {
  // Further back, the latest day came from a wrong clock, which must not block the payouts
  // until real time has caught up with it.
  return latest !== null && day <= latest && Date.parse(latest) - Date.parse(day) <= SETBACK_MS;
}

/** Pay up to `amount` coins on `day`, as far as the day's cap allows. */
export function award(ledger: CoinLedger, amount: number, day: string): Payout {
  // A day just before the latest one (clock set back) shares its cap instead of opening a new one.
  const sameDay = isSameLedgerDay(ledger.day, day);
  const spent = sameDay ? ledger.today : 0;
  const wanted = Number.isFinite(amount) ? Math.floor(amount) : 0;
  const granted = Math.max(0, Math.min(wanted, DAILY_COIN_CAP - spent));
  if (!granted) return { ledger, granted: 0 };
  return {
    granted,
    ledger: {
      ...ledger,
      total: ledger.total + granted,
      day: sameDay ? ledger.day : day,
      today: spent + granted,
    },
  };
}

/**
 * Pay the milestone `id`, worth `amount` coins, once ever. It counts toward the day's cap:
 * what does not fit stays claimable by asking again on a later day.
 */
export function milestone(ledger: CoinLedger, id: string, amount: number, day: string): Payout {
  const paid = Object.hasOwn(ledger.milestones, id) ? ledger.milestones[id]! : 0;
  const result = award(ledger, amount - paid, day);
  if (!result.granted) return result;
  return {
    granted: result.granted,
    ledger: {
      ...result.ledger,
      milestones: { ...result.ledger.milestones, [id]: paid + result.granted },
    },
  };
}
