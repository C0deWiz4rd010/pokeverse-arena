/**
 * Runs the coach's search on the main thread in short slices, so taps and animations go on.
 * No worker: a search takes well under a second on most devices.
 */
import { analyse } from '../../../game/coach/analyse';
import type { BattleRecord, CoachResult } from '../../../game/coach/types';

export const COACH_SLICE_MS = 12;

export interface CoachHandlers {
  progress(value: number): void;
  done(result: CoachResult): void;
}

/** Starts the search; the returned function cancels it, and nothing is called after that. */
export function runCoach(
  record: BattleRecord,
  handlers: CoachHandlers,
  job: (record: BattleRecord) => Generator<number, CoachResult, undefined> = analyse,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let search: Generator<number, CoachResult, undefined> | null = null;
  const slice = (): void => {
    try {
      search ??= job(record);
      const start = performance.now();
      let last = start;
      let longest = 0;
      let value = 0;
      // Stop while the longest step so far still fits into the slice.
      do {
        const step = search.next();
        if (step.done) {
          handlers.done(step.value);
          return;
        }
        value = step.value;
        const now = performance.now();
        longest = Math.max(longest, now - last);
        last = now;
      } while (last - start + longest < COACH_SLICE_MS);
      handlers.progress(value);
      timer = setTimeout(slice, 0);
    } catch {
      handlers.done({ kind: 'unavailable' });
    }
  };
  timer = setTimeout(slice, 0);
  return () => clearTimeout(timer);
}
