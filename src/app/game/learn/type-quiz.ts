/**
 * Type training: short rounds over the type chart that lean towards what the player does not
 * know yet. Answers always come from the chart itself; chance comes from a seed.
 */
import { isRecord, type Guard } from '../../core/storage/guards';
import { SeededRng } from '../../core/utils/rng';
import {
  POKEMON_TYPES,
  effectiveness,
  isPokemonType,
  type PokemonType,
} from '../../core/utils/type-chart';

export type Multiplier = 0 | 0.25 | 0.5 | 1 | 2 | 4;

export interface Question {
  /** `fire>grass` or `fire>grass+steel` (defending types sorted). */
  readonly key: string;
  readonly attacker: PokemonType;
  readonly defender: readonly PokemonType[];
  readonly answer: Multiplier;
}

/** How well one matchup is known: box 0 (missed) to 4 (safe). */
export interface Cell {
  readonly box: 0 | 1 | 2 | 3 | 4;
  readonly right: number;
  readonly wrong: number;
}

export interface Mastery {
  readonly cells: Readonly<Record<string, Cell>>;
  readonly rounds: number;
  readonly answered: number;
  readonly best: number;
}

export interface Round {
  readonly questions: readonly Question[];
  /** Number of questions answered; the next one to ask. */
  readonly index: number;
  readonly answers: readonly Multiplier[];
  /** Matchups that were put back into the round after a miss. */
  readonly repeated: readonly string[];
  /** Practising mistakes: every question was asked for, so none may give way to a repeat. */
  readonly practice: boolean;
}

export const ROUND_LENGTH = 10;
/** A matchup counts as learned from this box on. */
export const LEARNED_BOX = 3;
export const SINGLE_MATCHUPS = POKEMON_TYPES.length * POKEMON_TYPES.length;
export const MAX_CELLS = 1000;
const PAIRS_AFTER = 30;
const PAIRS_PER_ROUND = 3;
const MAX_REVIEW = 6;
const REPEAT_GAP = 3;
const MAX_COUNT = 100000;

export const EMPTY_MASTERY: Mastery = { cells: {}, rounds: 0, answered: 0, best: 0 };

function question(attacker: PokemonType, defender: readonly PokemonType[]): Question {
  const sorted = [...defender].sort();
  return {
    key: `${attacker}>${sorted.join('+')}`,
    attacker,
    defender: sorted,
    answer: effectiveness(attacker, sorted) as Multiplier,
  };
}

/** The question behind a stored key, or `null` when it is not a matchup. */
export function questionFor(key: string): Question | null {
  const [attacker = '', rest = '', extra] = key.split('>');
  const defender = rest.split('+');
  if (extra !== undefined || !isPokemonType(attacker) || defender.length > 2) return null;
  if (!defender.every(isPokemonType) || new Set(defender).size !== defender.length) return null;
  const q = question(attacker, defender);
  return q.key === key ? q : null;
}

const SINGLES: readonly Question[] = POKEMON_TYPES.flatMap((a) =>
  POKEMON_TYPES.map((d) => question(a, [d])),
);
const PAIRS: readonly Question[] = POKEMON_TYPES.flatMap((a) =>
  POKEMON_TYPES.flatMap((d, i) => POKEMON_TYPES.slice(i + 1).map((e) => question(a, [d, e]))),
);

/** Answer classes and how often each is asked, so that neutral does not dominate. */
const CLASSES: readonly { readonly answers: readonly Multiplier[]; readonly share: number }[] = [
  { answers: [2, 4], share: 0.35 },
  { answers: [0.5, 0.25], share: 0.3 },
  { answers: [0], share: 0.15 },
  { answers: [1], share: 0.2 },
];

const BOX_WEIGHT = [8, 4, 2, 1, 0.3];

function drawClass(rng: SeededRng): readonly Multiplier[] {
  let roll = rng.next();
  for (const c of CLASSES) {
    roll -= c.share;
    if (roll < 0) return c.answers;
  }
  return CLASSES[CLASSES.length - 1]!.answers;
}

function drawWeighted(rng: SeededRng, pool: readonly Question[], weight: (q: Question) => number) {
  const weights = pool.map(weight);
  let roll = rng.next() * weights.reduce((sum, w) => sum + w, 0);
  const at = weights.findIndex((w) => (roll -= w) < 0);
  return pool[at < 0 ? pool.length - 1 : at]!;
}

/**
 * A round of {@link ROUND_LENGTH} different matchups; with `only` (the mistakes of the last
 * round) up to that many of the given ones.
 */
export function buildRound(
  m: Mastery,
  seed: string,
  opts: { readonly only?: readonly string[] } = {},
): Round {
  const rng = new SeededRng(seed);
  const start = { index: 0, answers: [], repeated: [], practice: !!opts.only };
  if (opts.only) {
    const known = [...new Set(opts.only)].map(questionFor).filter((q): q is Question => !!q);
    return { ...start, questions: rng.shuffle(known).slice(0, ROUND_LENGTH) };
  }

  const missed = new Set<string>();
  for (const [key, cell] of Object.entries(m.cells)) {
    if (cell.wrong > 0) for (const t of questionFor(key)?.defender ?? []) missed.add(t);
  }
  const weight = (q: Question) => {
    const cell = m.cells[q.key];
    return (cell ? BOX_WEIGHT[cell.box]! : 3) + (q.defender.some((t) => missed.has(t)) ? 2 : 0);
  };

  const pairs = new Set<number>();
  if (m.answered >= PAIRS_AFTER) {
    const places = rng.shuffle(Array.from({ length: ROUND_LENGTH }, (_, i) => i));
    for (const i of places.slice(0, PAIRS_PER_ROUND)) pairs.add(i);
  }

  const picked = new Map<string, Question>();
  let reviews = 0;
  for (let i = 0; i < ROUND_LENGTH; i++) {
    const answers = drawClass(rng);
    const source = pairs.has(i) ? PAIRS : SINGLES;
    let pool = source.filter((q) => !picked.has(q.key) && answers.includes(q.answer));
    if (reviews >= MAX_REVIEW) {
      const unseen = pool.filter((q) => !m.cells[q.key]);
      if (unseen.length) pool = unseen;
    }
    const q = drawWeighted(rng, pool, weight);
    if (m.cells[q.key]) reviews++;
    picked.set(q.key, q);
  }
  return { ...start, questions: [...picked.values()] };
}

export function choicesFor(q: Question): Multiplier[] {
  return q.defender.length === 1 ? [0, 0.5, 1, 2] : [0, 0.25, 0.5, 1, 2, 4];
}

/** Over the limit, well known two-type matchups go first; the single types are the goal. */
function trimmed(cells: Record<string, Cell>): Record<string, Cell> {
  const entries = Object.entries(cells);
  if (entries.length <= MAX_CELLS) return cells;
  const rank = ([key, cell]: [string, Cell]) => (key.includes('+') ? 10 + cell.box : 0);
  return Object.fromEntries(entries.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_CELLS));
}

/** Put a missed matchup back a few questions later, in place of one not asked yet. */
function askAgain(round: Round, at: number): Round {
  const missed = round.questions[at]!;
  if (round.practice || round.repeated.includes(missed.key)) return round;
  const last = round.questions.length - 1;
  const free = (i: number) => i > at && !round.repeated.includes(round.questions[i]!.key);
  const later = round.questions.map((_, i) => i).filter(free);
  const target = later.find((i) => i >= Math.min(at + REPEAT_GAP, last)) ?? later.at(-1);
  if (target === undefined) return round;
  const questions = round.questions.map((q, i) => (i === target ? missed : q));
  return { ...round, questions, repeated: [...round.repeated, missed.key] };
}

export function answer(
  round: Round,
  m: Mastery,
  choice: Multiplier,
): { round: Round; mastery: Mastery; correct: boolean } {
  const q = round.questions[round.index];
  if (!q) return { round, mastery: m, correct: false };
  const correct = choice === q.answer;
  const cell = m.cells[q.key] ?? { box: 0, right: 0, wrong: 0 };
  const next: Cell = {
    box: correct ? (Math.min(4, cell.box + 1) as Cell['box']) : 0,
    right: Math.min(MAX_COUNT, cell.right + +correct),
    wrong: Math.min(MAX_COUNT, cell.wrong + +!correct),
  };
  let after: Round = { ...round, index: round.index + 1, answers: [...round.answers, choice] };
  if (!correct) after = askAgain(after, round.index);
  const done = after.index >= after.questions.length;
  return {
    round: after,
    correct,
    mastery: {
      cells: trimmed({ ...m.cells, [q.key]: next }),
      rounds: m.rounds + +done,
      answered: Math.min(MAX_COUNT, m.answered + 1),
      best: done ? Math.max(m.best, score(after)) : m.best,
    },
  };
}

function score(round: Round): number {
  return round.answers.filter((a, i) => a === round.questions[i]?.answer).length;
}

/** Single-type matchups that are learned, of {@link SINGLE_MATCHUPS}. */
export function learnedCount(m: Mastery): number {
  return Object.entries(m.cells).filter(
    ([key, cell]) => cell.box >= LEARNED_BOX && !key.includes('+'),
  ).length;
}

export function summary(
  round: Round,
  m: Mastery,
): { score: number; missed: Question[]; learned: number } {
  const missed = new Map<string, Question>();
  round.answers.forEach((a, i) => {
    const q = round.questions[i]!;
    if (a !== q.answer) missed.set(q.key, q);
  });
  return { score: score(round), missed: [...missed.values()], learned: learnedCount(m) };
}

function count(v: unknown, max = MAX_COUNT): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.min(max, Math.max(0, Math.floor(v)))
    : 0;
}

/** Shape guard for the stored progress: unknown matchups are dropped, numbers clamped. */
export const parseMastery: Guard<Mastery> = (v) => {
  if (!isRecord(v) || !isRecord(v['cells'])) return undefined;
  const cells: Record<string, Cell> = {};
  for (const [key, raw] of Object.entries(v['cells']).slice(0, MAX_CELLS * 4)) {
    if (!questionFor(key) || !isRecord(raw)) continue;
    cells[key] = {
      box: count(raw['box'], 4) as Cell['box'],
      right: count(raw['right']),
      wrong: count(raw['wrong']),
    };
  }
  return {
    cells: trimmed(cells),
    rounds: count(v['rounds']),
    answered: count(v['answered']),
    best: count(v['best'], ROUND_LENGTH),
  };
};
