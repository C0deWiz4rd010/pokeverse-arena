import { SeededRng } from '../../core/utils/rng';
import { interpolate } from '../../core/i18n/i18n-params';
import { asCount, asNullable, withDefaults, type Guard } from '../../core/storage/guards';
import type { BattleEvent } from '../engine';

/**
 * Daily Challenge — pure logic.
 *
 * Every calendar day (UTC) derives one deterministic matchup from the date, so
 * every trainer in the world fights the same battle with the same seed. The
 * streak record tracks consecutive daily wins; only the first attempt of a day
 * counts (retries are for fun).
 */

export interface DailyMatchup {
  readonly key: string;
  readonly playerId: number;
  readonly opponentId: number;
  readonly level: number;
  /** Seed for the battle engine — same for everyone on the same day. */
  readonly seed: string;
}

export interface DailyRecord {
  /** Day key of the last *counted* attempt (first attempt of that day). */
  readonly lastKey: string | null;
  /** Day key of the last counted win. */
  readonly lastWonKey: string | null;
  /** Consecutive-day win streak as of `lastKey`. */
  readonly streak: number;
  readonly best: number;
  readonly wins: number;
  readonly plays: number;
}

export const EMPTY_DAILY: DailyRecord = {
  lastKey: null,
  lastWonKey: null,
  streak: 0,
  best: 0,
  wins: 0,
  plays: 0,
};

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;
const asDayKey = asNullable<string>((v) =>
  typeof v === 'string' && DAY_KEY.test(v) ? v : undefined,
);

/** Shape guard for a stored {@link DailyRecord}; damaged fields fall back to {@link EMPTY_DAILY}. */
export const asDailyRecord: Guard<DailyRecord> = withDefaults<DailyRecord>(EMPTY_DAILY, {
  lastKey: asDayKey,
  lastWonKey: asDayKey,
  streak: asCount,
  best: asCount,
  wins: asCount,
  plays: asCount,
});

const HIGHEST_DEX_ID = 1025;

/** Today's day key, UTC — 'YYYY-MM-DD'. */
export function dailyKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/** The day key immediately before `key`. */
export function previousKey(key: string): string {
  const d = new Date(key + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return dailyKey(d);
}

/** The unique, deterministic matchup for a day key. */
export function dailyMatchup(key: string, highestId = HIGHEST_DEX_ID): DailyMatchup {
  const rng = new SeededRng('daily-' + key);
  const playerId = rng.int(1, highestId);
  let opponentId = rng.int(1, highestId);
  if (opponentId === playerId) opponentId = (opponentId % highestId) + 1;
  return { key, playerId, opponentId, level: 50, seed: 'daily-' + key };
}

/** Has the day already been won / attempted? */
export function wonOn(rec: DailyRecord, key: string): boolean {
  return rec.lastWonKey === key;
}
export function playedOn(rec: DailyRecord, key: string): boolean {
  return rec.lastKey === key;
}

/**
 * The streak to *display* for day `key`: the stored streak is only alive if
 * the last counted win was today or yesterday — otherwise it has lapsed.
 */
export function currentStreak(rec: DailyRecord, key: string): number {
  if (rec.lastWonKey === key || rec.lastWonKey === previousKey(key)) return rec.streak;
  return 0;
}

/**
 * Fold a finished battle into the record. Only the first attempt per day
 * counts; later attempts return the record unchanged. A win extends the
 * streak when yesterday was also won, otherwise starts a new one; a loss
 * breaks it.
 */
export function recordDailyResult(rec: DailyRecord, key: string, won: boolean): DailyRecord {
  if (playedOn(rec, key)) return rec;
  const plays = rec.plays + 1;
  if (!won) {
    return { ...rec, lastKey: key, streak: 0, plays };
  }
  const streak = rec.lastWonKey === previousKey(key) ? rec.streak + 1 : 1;
  return {
    lastKey: key,
    lastWonKey: key,
    streak,
    best: Math.max(rec.best, streak),
    wins: rec.wins + 1,
    plays,
  };
}

/* --------------------------------------------------------------- sharing */

/** The first ever Daily Challenge day — share texts count up from here. */
export const DAILY_EPOCH = '2026-07-01';

/** 1-based challenge number for a day key (#1 on the epoch day). */
export function dailyNumber(key: string): number {
  const ms = Date.parse(key + 'T00:00:00Z') - Date.parse(DAILY_EPOCH + 'T00:00:00Z');
  return Math.floor(ms / 86_400_000) + 1;
}

/**
 * One emoji per player turn, Wordle-style:
 * 🟩 super effective · 🟨 neutral · 🟥 resisted · 🟪 immune · ⬜ miss,
 * with 💥 replacing the square on a critical hit.
 */
export function turnEmoji(events: readonly BattleEvent[]): string {
  const mark = '⬜';
  let sawMove = false;
  for (const e of events) {
    if (e.kind === 'move' && e.side === 0) sawMove = true;
    if (e.kind === 'miss' && e.side === 0) return '⬜';
    if (sawMove && e.kind === 'damage' && e.side === 1) {
      if (e.crit) return '💥';
      if (e.effectiveness === 0) return '🟪';
      if (e.effectiveness > 1) return '🟩';
      if (e.effectiveness < 1) return '🟥';
      return '🟨';
    }
  }
  return mark;
}

export interface ShareInput {
  readonly key: string;
  readonly won: boolean;
  readonly turns: number;
  readonly streak: number;
  readonly marks: readonly string[];
}

/** How the share text's sentences are worded (`I18nService` in the app, English by default). */
export interface ShareWording {
  t(text: string, params?: readonly unknown[]): string;
  plural(count: number, one: string, other: string): string;
  /** The day key as it should read. */
  date(key: string): string;
}

const ENGLISH: ShareWording = {
  t: (text, params) => interpolate(text, params),
  plural: (count, one, other) => interpolate(count === 1 ? one : other, [count]),
  date: (key) => key,
};

/** The Wordle-style share text for a finished daily battle. */
export function buildShareText(input: ShareInput, say: ShareWording = ENGLISH): string {
  const head = say.t('PokéVerse Daily #{0} · {1}', [dailyNumber(input.key), say.date(input.key)]);
  let outcome = input.won
    ? say.plural(input.turns, '🏆 Won in {0} turn', '🏆 Won in {0} turns')
    : say.plural(input.turns, '💀 Defeated after {0} turn', '💀 Defeated after {0} turns');
  if (input.won && input.streak > 0) {
    outcome += ` · ${say.t('🔥 {0}-day streak', [input.streak])}`;
  }
  const rows: string[] = [];
  for (let i = 0; i < input.marks.length; i += 10) {
    rows.push(input.marks.slice(i, i + 10).join(''));
  }
  return [head, outcome, ...rows, say.t('Same seed for every trainer — PokéVerse Arena')].join(
    '\n',
  );
}
