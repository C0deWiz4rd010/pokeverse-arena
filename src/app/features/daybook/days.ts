/** How one day of the past looks in the record, and the sentence that says it. */
import { pointsOf } from '../../game/modes/daybook/meta';
import { stars } from '../../game/modes/daybook/score';
import { DAYBOOK_EPOCH } from '../../game/modes/daybook/seed';
import type { DayEntry } from '../../game/modes/daybook/types';

export const RECORD_DAYS = 30;
const DAY_MS = 86_400_000;

export interface DayMark {
  readonly day: string;
  readonly kind: 'filled' | 'unfinished' | 'none';
  readonly points: number;
  readonly stars: number;
  readonly entry: DayEntry | null;
}

/** The days with a page, oldest first: at most {@link RECORD_DAYS}, none before the first page. */
export function recordDays(history: readonly DayEntry[], today: string): DayMark[] {
  const marks: DayMark[] = [];
  for (let back = RECORD_DAYS - 1; back >= 0; back--) {
    const day = new Date(Date.parse(today) - back * DAY_MS).toISOString().slice(0, 10);
    if (day < DAYBOOK_EPOCH) continue;
    const entry = history.find((e) => e.day === day) ?? null;
    const points = entry ? pointsOf(entry) : 0;
    marks.push({
      day,
      kind: !entry ? 'none' : entry.complete ? 'filled' : 'unfinished',
      points,
      stars: entry?.complete ? stars(points) : 0,
      entry,
    });
  }
  return marks;
}

export const starText = (got: number): string => '★'.repeat(got) + '☆'.repeat(3 - got);

/** The key and parameters of the sentence about a day; `date` is the formatted day. */
export function daySentence(mark: DayMark, date: string): [string, (string | number)[]] {
  switch (mark.kind) {
    case 'filled':
      return ['{0}: {1} of 400 points, {2} of 3 stars', [date, mark.points, mark.stars]];
    case 'unfinished':
      return ['{0}: unfinished, {1} points', [date, mark.points]];
    default:
      return ['{0}: no page', [date]];
  }
}
