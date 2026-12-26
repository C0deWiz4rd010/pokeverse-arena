/**
 * The long-term progress of the Hatchery and a glance at its saves. The Play page and the profile
 * read this file, so it must stay small: no imports of the data, the search or the rules of a run.
 */
import { asCount, isRecord, type Guard } from '../../../core/storage/guards';
import { isNationalDexId } from '../../../core/utils/dex';
import { hasBig } from './score';
import type { Animal, HatcheryMeta, HatcheryState, Known, Sex, Six } from './types';

export const HATCHERY_META_KEY = 'modes:hatchery:meta';
export const HATCHERY_RUN_KEY = 'modes:hatchery:run';

/** Heirs in the family tree; the oldest drops out. */
export const MAX_LINEAGE = 100;
const MAX_SEED = 100;
const MAX_MOVE = 99_999;
const MAX_MOVES = 4;
const MAX_NATURE = 24;
const MAX_VALUE = 31;
const MAX_POINTS = 20_000;
const MAX_LINKS = 99;
const BIG = 3;

export const EMPTY_HATCHERY_META: HatcheryMeta = {
  v: 1,
  settled: null,
  runs: 0,
  points: 0,
  best: 0,
  big: 0,
  bigClean: 0,
  chain: 0,
  heir: null,
  lineage: [],
};

const count = (v: unknown): number => asCount(v) ?? 0;
const upTo = (v: unknown, max: number): number | null => {
  const n = asCount(v);
  return n !== undefined && n <= max ? n : null;
};
const asDex = (v: unknown): number | null =>
  typeof v === 'number' && isNationalDexId(v) ? v : null;

function asMoves(v: unknown): Known[] | null {
  if (!Array.isArray(v) || v.length > MAX_MOVES) return null;
  const moves: Known[] = [];
  for (const one of v as unknown[]) {
    if (!isRecord(one)) return null;
    const id = upTo(one['id'], MAX_MOVE);
    const links = upTo(one['links'], MAX_LINKS);
    if (!id || !links || moves.some((move) => move.id === id)) return null;
    moves.push({ id, links });
  }
  return moves;
}

function asParents(v: unknown): readonly [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null;
  const [mother, father] = (v as unknown[]).map(asDex);
  return mother && father ? [mother, father] : null;
}

/** An heir as {@link heirOf} made it. A damaged one is lost, the rest of the progress is not. */
function asHeir(v: unknown): Animal | null {
  if (!isRecord(v)) return null;
  const { sex, shiny, ivs } = v;
  const dex = asDex(v['dex']);
  const nature = upTo(v['nature'], MAX_NATURE);
  const moves = asMoves(v['moves']);
  const from = asParents(v['from']);
  if (!dex || nature === null || !moves || !from) return null;
  if (sex !== 'f' && sex !== 'm' && sex !== 'n') return null;
  if (!Array.isArray(ivs) || ivs.length !== 6) return null;
  const values = (ivs as unknown[]).map((value) => upTo(value, MAX_VALUE));
  if (values.includes(null)) return null;
  return heir(dex, sex, nature, values as unknown as Six, moves, shiny === true, from);
}

type Ancestor = HatcheryMeta['lineage'][number];

function asLineage(v: unknown): Ancestor[] {
  if (!Array.isArray(v)) return [];
  return (v as unknown[]).slice(-MAX_LINEAGE).flatMap((one): Ancestor[] => {
    if (!isRecord(one)) return [];
    const dex = asDex(one['dex']);
    const nature = upTo(one['nature'], MAX_NATURE);
    const moves = asMoves(one['moves']);
    const from = asParents(one['from']);
    return dex && nature !== null && moves && from ? [{ dex, nature, moves, from }] : [];
  });
}

/** Damaged fields fall back to empty, so one bad entry never costs the whole progress. */
export const asHatcheryMeta: Guard<HatcheryMeta> = (v) => {
  if (!isRecord(v) || v['v'] !== 1) return undefined;
  const { settled } = v;
  return {
    v: 1,
    settled: typeof settled === 'string' && settled.length <= MAX_SEED ? settled : null,
    runs: count(v['runs']),
    points: count(v['points']),
    best: count(v['best']),
    big: count(v['big']),
    bigClean: count(v['bigClean']),
    chain: count(v['chain']),
    heir: asHeir(v['heir']),
    lineage: asLineage(v['lineage']),
  };
};

const heir = (
  dex: number,
  sex: Sex,
  nature: number,
  ivs: Six,
  moves: readonly Known[],
  shiny: boolean,
  from: readonly [number, number],
): Animal => ({
  // The next run gives it a number of its own.
  id: 1,
  dex,
  sex,
  nature,
  ivs,
  // A chain belongs to one run.
  moves: moves.map(({ id }) => ({ id, links: 1 })),
  gen: 0,
  judged: true,
  shiny,
  from,
});

/** What is left of an animal in the next run: a fifth of every value is lost. */
export function heirOf({ dex, sex, nature, ivs, moves, shiny, from }: Animal): Animal | null {
  const values = ivs.map((value) => Math.floor((value * 4) / 5)) as unknown as Six;
  return from && heir(dex, sex, nature, values, moves, shiny, from);
}

/** The longest chain of a move in this run; only a child has one longer than 1. */
const chainOf = ({ stable, delivered }: HatcheryState): number =>
  Math.max(
    0,
    ...[...stable, ...delivered.map(({ animal }) => animal)]
      .filter(({ gen }) => gen > 0)
      .flatMap(({ moves }) => moves.map(({ links }) => links)),
  );

/** Write down the longest chain as soon as an animal hatches. The same object = nothing new. */
export function noteChain(meta: HatcheryMeta, run: HatcheryState): HatcheryMeta {
  const chain = chainOf(run);
  return chain > meta.chain ? { ...meta, chain } : meta;
}

/** Whether the big order was done without any tip, or with a perfect value. */
const isClean = ({ delivered, tips }: HatcheryState): boolean =>
  delivered.some(
    ({ order, animal }) =>
      // Tips are only counted until this order is done.
      order.kind === BIG && (tips === 0 || animal.ivs[order.stat] === MAX_VALUE),
  );

/**
 * Record a run once, for settle and for seal. One that was given up only leaves the mark and what
 * has hatched: it brings no reputation and is never the best.
 */
export function applyRun(meta: HatcheryMeta, seed: string, run: HatcheryState): HatcheryMeta {
  if (meta.settled === seed) return meta;
  const next = { ...noteChain(meta, run), settled: seed };
  if (!run.closed) return next;
  const chosen = run.stable.find(({ id }) => id === run.heir);
  const grown = chosen ? heirOf(chosen) : null;
  const ancestor = grown?.from && {
    dex: grown.dex,
    nature: grown.nature,
    moves: chosen!.moves,
    from: grown.from,
  };
  return {
    ...next,
    runs: meta.runs + 1,
    points: meta.points + run.points,
    best: Math.max(meta.best, run.points),
    big: meta.big + Number(hasBig(run)),
    bigClean: meta.bigClean + Number(isClean(run)),
    heir: grown ?? meta.heir,
    lineage: ancestor ? [...meta.lineage, ancestor].slice(-MAX_LINEAGE) : meta.lineage,
  };
}

/** An open run as the Play page shows it. */
export interface HatcheryPeek {
  /** The day of a daily run, whatever day it is now; null = a free run. */
  readonly day: string | null;
  /** One more than `weeks` on the closing day; 0 = the animals are not chosen yet. */
  readonly week: number;
  readonly weeks: 12 | 6;
  readonly points: number;
}

/**
 * The open run, from the raw meta and run saves. What is shown must be in range, or Play would keep
 * offering a damaged run that the page refuses; the rest is checked only there.
 */
export function peekHatchery(rawMeta: unknown, rawRun: unknown): HatcheryPeek | null {
  if (!isRecord(rawRun) || rawRun['mode'] !== 'hatchery' || rawRun['v'] !== 1) return null;
  const { seed, day, state } = rawRun;
  if (typeof seed !== 'string' || !isRecord(state) || state['gen'] !== 1) return null;
  // Given up in another tab, or finished.
  if (isRecord(rawMeta) && rawMeta['settled'] === seed) return null;
  const { phase, weeks } = state;
  if (weeks !== 12 && weeks !== 6) return null;
  const week = upTo(state['week'], weeks + 1);
  const points = upTo(state['points'], MAX_POINTS);
  if (!week || points === null) return null;
  const isRight =
    phase === 'closing' ? week === weeks + 1 : phase === 'week' ? week <= weeks : phase === 'pick';
  if (!isRight) return null;
  return {
    day: typeof day === 'string' ? day : null,
    week: phase === 'pick' ? 0 : week,
    weeks,
    points,
  };
}
