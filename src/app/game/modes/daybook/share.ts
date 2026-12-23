/** The share text of a page. It never names a species, a size or a path. */
import { interpolate } from '../../../core/i18n/i18n-params';
import type { ShareWording } from '../../daily/daily';
import { daybookNumber } from './seed';
import { stars, total } from './score';
import type { Scores } from './types';

export interface DaybookShareInput {
  readonly day: string;
  readonly scores: Scores;
  /** Pass it only for today's page; shown from two days on. */
  readonly streak?: number;
}

const ENGLISH: ShareWording = {
  t: (text, params) => interpolate(text, params),
  plural: (count, one, other) => interpolate(count === 1 ? one : other, [count]),
  date: (key) => key,
};

/** One row per puzzle, in the order of the page. */
const ROWS = ['📖', '🔊', '📏', '🌉'] as const;

const mark = (score: number): string =>
  score >= 80 ? '🟩' : score >= 40 ? '🟨' : score > 0 ? '🟧' : '🟥';

export function buildDaybookShare(input: DaybookShareInput, say: ShareWording = ENGLISH): string {
  const points = total(input.scores);
  const got = stars(points);
  const streak = input.streak ?? 0;
  return [
    say.t('PokéVerse Daybook #{0} · {1}', [daybookNumber(input.day), say.date(input.day)]),
    `${'★'.repeat(got)}${'☆'.repeat(3 - got)} ${points}/400`,
    ...input.scores.map((score, i) => `${ROWS[i]}${mark(score)} ${score}`),
    ...(streak >= 2 ? [say.t('🔥 {0}-day streak', [streak])] : []),
    say.t('Same puzzles for every trainer — PokéVerse Arena'),
  ].join('\n');
}
