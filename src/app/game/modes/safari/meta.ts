/**
 * The long-term progress of the Safari and a glance at its saves. The Play page reads this file, so
 * it must stay small: no imports of traits, region data or the rules of a run. For the profile: facts.ts.
 */
import { asCount, asIdList, isRecord, type Guard } from '../../../core/storage/guards';
import { isNationalDexId } from '../../../core/utils/dex';
import { SAFARI_REGIONS, speciesOf } from './areas';
import { MAX_BALLS, MAX_POINTS, MAX_STEPS } from './limits';
import { stars } from './score';
import type { Catch, Rank, RegionId, SafariMeta, SafariRegion, SafariState } from './types';

export { SAFARI_META_KEY } from './facts';
export const SAFARI_RUN_KEY = 'modes:safari:run';

/** Room for a full book (387 areas, at most 33 species each) and later data. */
const MAX_AREAS = 600;
const MAX_SPECIES = 60;
export const TOP_RANK = 5;
/** Stars that open the next rank. */
export const RANK_STARS = 2;

export const EMPTY_SAFARI_META: SafariMeta = {
  v: 1,
  settled: null,
  runs: 0,
  stars: 0,
  best: 0,
  rank: 1,
  pick: 1,
  calm: 0,
  looked: false,
  book: {},
  complete: [],
};

const count = (v: unknown): number => asCount(v) ?? 0;
const upTo = (v: unknown, max: number): number | null => {
  const n = asCount(v);
  return n !== undefined && n <= max ? n : null;
};
const asRank = (v: unknown): Rank => Math.min(TOP_RANK, Math.max(1, count(v))) as Rank;
const isAreaKey = (key: string): boolean => /^[1-9]\d{0,5}$/.test(key);

function asBook(v: unknown): SafariMeta['book'] {
  if (!isRecord(v)) return {};
  const book: Record<string, readonly number[]> = {};
  for (const [area, raw] of Object.entries(v)
    .filter(([key]) => isAreaKey(key))
    .slice(0, MAX_AREAS)) {
    const ids = (asIdList(raw) ?? []).filter(isNationalDexId).slice(0, MAX_SPECIES);
    if (ids.length) book[area] = ids;
  }
  return book;
}

/** Damaged fields fall back to empty, so one bad entry never costs the whole book. */
export const asSafariMeta: Guard<SafariMeta> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { settled } = v;
  const rank = asRank(v['rank']);
  return {
    v: 1,
    settled: typeof settled === 'string' && settled.length <= 100 ? settled : null,
    runs: count(v['runs']),
    stars: count(v['stars']),
    best: count(v['best']),
    rank,
    // Saves from before the choice of the rank have none.
    pick: Math.min(rank, asRank(v['pick'])) as Rank,
    calm: count(v['calm']),
    looked: v['looked'] === true,
    book: asBook(v['book']),
    complete: (asIdList(v['complete']) ?? []).slice(0, MAX_AREAS),
  };
};

/**
 * Mark the areas of a region whose species are all in the book. The same object back = nothing new.
 * One that is complete stays so, also when a newer data file adds species.
 */
export function markComplete(meta: SafariMeta, region: SafariRegion): SafariMeta {
  const { book, complete } = meta;
  const full = region.areas.filter(
    (area) =>
      book[area.id] &&
      !complete.includes(area.id) &&
      speciesOf(area).every((id) => book[area.id]!.includes(id)),
  );
  return full.length ? { ...meta, complete: [...complete, ...full.map(({ id }) => id)] } : meta;
}

/**
 * Write catches that are safe into the book. The same object back = nothing new. Without the file
 * of the region nothing gets complete here; {@link markComplete} makes up for it later.
 */
export function addToBook(
  meta: SafariMeta,
  catches: readonly Catch[],
  region: SafariRegion | null,
): SafariMeta {
  const book: Record<string, readonly number[]> = { ...meta.book };
  let isNew = false;
  for (const { id, a } of catches) {
    const ids = book[a] ?? [];
    if (ids.includes(id) || ids.length >= MAX_SPECIES) continue;
    if (!ids.length && Object.keys(book).length >= MAX_AREAS) continue;
    book[a] = [...ids, id].sort((x, y) => x - y);
    isNew = true;
  }
  const next = isNew ? { ...meta, book } : meta;
  return region ? markComplete(next, region) : next;
}

/**
 * Record a run once, for settle and for seal. One that was given up only leaves its safe species
 * and the mark: it brings no stars and counts for nothing else.
 */
export function applyRun(
  meta: SafariMeta,
  seed: string,
  run: SafariState,
  region: SafariRegion | null,
): SafariMeta {
  if (meta.settled === seed) return meta;
  const next = { ...addToBook(meta, run.done, region), settled: seed };
  if (run.phase !== 'end') return next;
  const won = stars(run.banked);
  const opened = won >= RANK_STARS ? Math.min(TOP_RANK, run.rank + 1) : 1;
  return {
    ...next,
    runs: meta.runs + 1,
    stars: meta.stars + won,
    best: Math.max(meta.best, run.banked),
    rank: Math.max(meta.rank, opened) as Rank,
    calm: meta.calm + (won > 0 && run.scares === 0 ? 1 : 0),
  };
}

/** An open run as the Play page shows it. */
export interface SafariPeek {
  readonly region: RegionId;
  /** The day of a daily run, whatever day it is now; null = a free run. */
  readonly day: string | null;
  readonly steps: number;
  readonly balls: number;
  /** Points that are safe. */
  readonly points: number;
}

/**
 * The open run, from the raw meta and run saves. What is shown must be in range, or Play would keep
 * offering a damaged run that the page refuses; the rest is checked only there.
 */
export function peekSafari(rawMeta: unknown, rawRun: unknown): SafariPeek | null {
  if (!isRecord(rawRun) || rawRun['mode'] !== 'safari' || rawRun['v'] !== 1) return null;
  const { seed, day, state } = rawRun;
  if (typeof seed !== 'string' || !isRecord(state)) return null;
  // Given up in another tab, or finished.
  if (isRecord(rawMeta) && rawMeta['settled'] === seed) return null;
  const { phase } = state;
  if (phase !== 'trail' && phase !== 'meet') return null;
  if ((phase === 'meet') !== isRecord(state['meet'])) return null;
  const region = SAFARI_REGIONS.find((id) => id === state['region']);
  const steps = upTo(state['steps'], MAX_STEPS);
  const balls = upTo(state['balls'], MAX_BALLS);
  const points = upTo(state['banked'], MAX_POINTS);
  if (!region || steps === null || balls === null || points === null) return null;
  // Without steps only an open meeting is left to play, and a meeting always has a ball.
  if (phase === 'meet' ? !balls : !steps) return null;
  return { region, day: typeof day === 'string' ? day : null, steps, balls, points };
}
