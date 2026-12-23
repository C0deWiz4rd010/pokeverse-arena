/**
 * Persisted tournament history & prize helpers, stored through the versioned app
 * store (`pv:tournaments:history`; the old raw key is imported once).
 */
import { appStore } from '../../core/storage/envelope-store';

export interface TournamentRecord {
  /** ISO date the run finished. */
  readonly date: string;
  readonly modeName: string;
  readonly formatName: string;
  /** Field size. */
  readonly field: number;
  /** 1 = champion. */
  readonly placement: number;
  readonly champion: string;
  readonly playerWon: boolean;
  /** Coins really paid for the run (the lifetime total is rebuilt from the sum of these). */
  readonly prize: number;
  /** Full prize of the run with its crystal-ball bonus, when a cup that day had already paid part of it. */
  readonly fullPrize?: number;
  /** Nominal crystal-ball bonus of a correct call (absent when no hit). */
  readonly pickBonus?: number;
}

const KEY = 'tournaments:history';
const CAP = 30;

export function loadHistory(): TournamentRecord[] {
  const list = appStore.read<unknown>(KEY, []);
  return Array.isArray(list) ? (list as TournamentRecord[]) : [];
}

export function pushHistory(record: TournamentRecord): TournamentRecord[] {
  const list = [record, ...loadHistory()].slice(0, CAP);
  appStore.write(KEY, list);
  return list;
}

/**
 * Lifetime tournament totals. Kept in their own monotonic aggregate store, because the run
 * history above is a rolling list of the last 30 runs — profile stats, coins and rank must
 * never shrink when an old run drops off it.
 */
export interface TournamentLifetime {
  readonly runs: number;
  /** Cups won (placement 1). */
  readonly titles: number;
  /** Player match wins across every run. */
  readonly matchWins: number;
  /** Coins won in prizes (crystal-ball bonuses included). */
  readonly prizes: number;
  /** Correct crystal-ball calls. */
  readonly pickemHits: number;
  /** Best placement ever (0 = no finished run yet). */
  readonly bestPlacement: number;
}

export const EMPTY_LIFETIME: TournamentLifetime = {
  runs: 0,
  titles: 0,
  matchWins: 0,
  prizes: 0,
  pickemHits: 0,
  bestPlacement: 0,
};

const LIFETIME_KEY = 'tournaments:stats';

const asLifetime = (v: unknown): TournamentLifetime | undefined => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const rec = v as Record<string, unknown>;
  const count = (k: keyof TournamentLifetime): number => {
    const n = rec[k];
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : 0;
  };
  return {
    runs: count('runs'),
    titles: count('titles'),
    matchWins: count('matchWins'),
    prizes: count('prizes'),
    pickemHits: count('pickemHits'),
    bestPlacement: count('bestPlacement'),
  };
};

/** Totals derived from a (possibly capped) history list — the one-time migration seed. */
export function lifetimeFromHistory(history: readonly TournamentRecord[]): TournamentLifetime {
  const places = history.map((h) => h.placement).filter((p) => p > 0);
  return {
    runs: history.length,
    titles: history.filter((h) => h.playerWon).length,
    matchWins: 0,
    prizes: history.reduce((sum, h) => sum + (h.prize ?? 0), 0),
    pickemHits: history.filter((h) => (h.pickBonus ?? 0) > 0).length,
    bestPlacement: places.length ? Math.min(...places) : 0,
  };
}

/**
 * The lifetime totals. The first read after the update seeds them once from the existing
 * history (so nobody loses their record) and stores them; from then on only
 * {@link recordLifetimeRun} / {@link recordLifetimeMatchWin} change them. Every read also
 * takes the field-wise maximum with what the history shows — the history is a subset of the
 * lifetime, so this never double counts, but a history restored from an older backup still
 * lifts the totals instead of being ignored.
 */
export function loadLifetime(): TournamentLifetime {
  const stored = appStore.read<TournamentLifetime | null>(LIFETIME_KEY, null, asLifetime);
  const fromHistory = lifetimeFromHistory(loadHistory());
  if (!stored) {
    appStore.write(LIFETIME_KEY, fromHistory);
    return fromHistory;
  }
  const best = [stored.bestPlacement, fromHistory.bestPlacement].filter((p) => p > 0);
  return {
    runs: Math.max(stored.runs, fromHistory.runs),
    titles: Math.max(stored.titles, fromHistory.titles),
    matchWins: stored.matchWins,
    prizes: Math.max(stored.prizes, fromHistory.prizes),
    pickemHits: Math.max(stored.pickemHits, fromHistory.pickemHits),
    bestPlacement: best.length ? Math.min(...best) : 0,
  };
}

/** Fold a finished run into the lifetime totals (monotonic). */
export function recordLifetimeRun(record: TournamentRecord): TournamentLifetime {
  const now = loadLifetime();
  const next: TournamentLifetime = {
    ...now,
    runs: now.runs + 1,
    titles: now.titles + (record.playerWon ? 1 : 0),
    prizes: now.prizes + Math.max(0, record.prize),
    pickemHits: now.pickemHits + ((record.pickBonus ?? 0) > 0 ? 1 : 0),
    bestPlacement:
      record.placement > 0 && (now.bestPlacement === 0 || record.placement < now.bestPlacement)
        ? record.placement
        : now.bestPlacement,
  };
  appStore.write(LIFETIME_KEY, next);
  return next;
}

/** Count one more player match win. */
export function recordLifetimeMatchWin(): TournamentLifetime {
  const now = loadLifetime();
  const next = { ...now, matchWins: now.matchWins + 1 };
  appStore.write(LIFETIME_KEY, next);
  return next;
}

/**
 * Prize for a finishing placement in a field. Winner gets the most; everyone who
 * finishes top half gets something. Scales with field size.
 */
export function prizeFor(placement: number, field: number): number {
  if (placement === 1) return 200 + field * 10;
  if (placement === 2) return 100 + field * 4;
  if (placement <= Math.ceil(field / 2)) return 40;
  return 15;
}
