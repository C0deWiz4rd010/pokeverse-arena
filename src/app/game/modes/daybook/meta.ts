/**
 * The long-term progress of the Daybook and a glance at its saves. Home, Play and the profile
 * read this file, so it must stay tiny: no imports of traits or generators.
 */
import { asCount, isRecord, type Guard } from '../../../core/storage/guards';
import { previousKey } from '../../daily/daily';
import type { DayEntry, DaybookMeta, Scores } from './types';

export const DAYBOOK_META_KEY = 'modes:daybook:meta';
export const HISTORY_DAYS = 30;

export const EMPTY_META: DaybookMeta = {
  v: 1,
  history: [],
  lastDay: null,
  streak: 0,
  best: 0,
  pages: 0,
  perfect: 0,
  shortBridges: 0,
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
const count = (v: unknown): number => asCount(v) ?? 0;

export const pointsOf = (entry: DayEntry): number => entry.scores.reduce((a, b) => a + b, 0);

function asEntry(v: unknown): DayEntry | null {
  if (!isRecord(v) || !isDay(v['day'])) return null;
  const scores = v['scores'];
  if (!Array.isArray(scores) || scores.length !== 4) return null;
  if (!scores.every((s) => asCount(s) !== undefined && (s as number) <= 100)) return null;
  return { day: v['day'], scores: scores as unknown as Scores, complete: v['complete'] === true };
}

/** Damaged fields fall back to empty, so one bad entry never costs the whole history. */
export const asDaybookMeta: Guard<DaybookMeta> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const history = Array.isArray(v['history'])
    ? v['history'].flatMap((raw) => asEntry(raw) ?? []).slice(0, HISTORY_DAYS)
    : [];
  return {
    v: 1,
    history,
    lastDay: isDay(v['lastDay']) ? v['lastDay'] : null,
    streak: count(v['streak']),
    best: count(v['best']),
    pages: count(v['pages']),
    perfect: count(v['perfect']),
    shortBridges: count(v['shortBridges']),
  };
};

export interface PageOutcome {
  readonly day: string;
  readonly scores: Scores;
  /** False for a page that was closed unfinished. */
  readonly complete: boolean;
  /** The bridge was crossed in the fewest steps. */
  readonly shortBridge?: boolean;
}

/** Fold one page into the progress. A day that is already complete never counts twice. */
export function applyPage(meta: DaybookMeta, page: PageOutcome): DaybookMeta {
  const { day, scores, complete } = page;
  const old = meta.history.find((e) => e.day === day);
  if (old?.complete) return meta;
  const entry: DayEntry = { day, scores, complete };
  const history = [entry, ...meta.history.filter((e) => e.day !== day)]
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, HISTORY_DAYS);
  if (!complete) return { ...meta, history };

  // An earlier day (clock set back) leaves the streak alone.
  const later = meta.lastDay === null || day > meta.lastDay;
  const streak = !later ? meta.streak : meta.lastDay === previousKey(day) ? meta.streak + 1 : 1;
  return {
    ...meta,
    history,
    lastDay: later ? day : meta.lastDay,
    streak,
    best: Math.max(meta.best, streak),
    pages: meta.pages + 1,
    perfect: meta.perfect + (pointsOf(entry) === 400 ? 1 : 0),
    shortBridges: meta.shortBridges + (page.shortBridge ? 1 : 0),
  };
}

/** The streak to show on `today`: it lapses once a whole day was missed. */
export function currentStreak(meta: DaybookMeta, today: string): number {
  const { lastDay, streak } = meta;
  return lastDay !== null && (lastDay >= today || lastDay === previousKey(today)) ? streak : 0;
}

export interface DaybookPeek {
  readonly state: 'open' | 'running' | 'done';
  /** Puzzle of today's running page, 1–4. */
  readonly puzzle: number;
  /** Today's points once done. */
  readonly points: number;
  /** Day of an older page that is still unfinished. */
  readonly staleDay: string | null;
}

/** What today looks like, from the raw meta and run saves (nothing is validated beyond need). */
export function peekDaybook(rawMeta: unknown, rawRun: unknown, today: string): DaybookPeek {
  const meta = asDaybookMeta(rawMeta) ?? EMPTY_META;
  const entry = meta.history.find((e) => e.day === today);
  const run = isRecord(rawRun) && rawRun['mode'] === 'daybook' ? rawRun : null;
  const day = run && isDay(run['day']) ? run['day'] : null;
  const state = run && isRecord(run['state']) ? run['state'] : null;
  const step = asCount(state?.['step']);
  const open =
    day !== null &&
    step !== undefined &&
    step <= 3 &&
    state?.['screen'] !== 'result' &&
    !meta.history.some((e) => e.day === day && e.complete);
  const running = !entry && open && day === today;
  return {
    state: entry ? 'done' : running ? 'running' : 'open',
    puzzle: running ? (step ?? 0) + 1 : 0,
    points: entry ? pointsOf(entry) : 0,
    staleDay: open && day !== today ? day : null,
  };
}
