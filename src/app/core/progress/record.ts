import { dailyKey } from '../../game/daily/daily';
import type { BattleMode, ProgressEvent } from '../../game/progress/events';
import { foughtOn } from '../../game/progress/journal';
import { applyProgress, readJournal } from '../../game/progress/store';
import { appStore } from '../storage/envelope-store';

/**
 * Report something that was just decided to the diary. Only lazy pages may import this, which
 * keeps the diary out of the startup bundle. `day` is today (UTC) unless the event belongs to
 * another one.
 */
export function recordProgress(event: ProgressEvent, day = dailyKey()): void {
  applyProgress(appStore, event, day);
}

/** Whether the diary already holds a battle of this mode on `day`. */
export function isRecorded(mode: BattleMode, day: string): boolean {
  return foughtOn(readJournal(appStore), mode, day);
}
