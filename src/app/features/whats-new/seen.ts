import { Injectable } from '@angular/core';
import { safeGet, safeSet } from '../../core/storage/safe-storage';
import { APP_VERSION } from '../../core/version';

/** The newest release whose notes this device has seen. A preference: a reset keeps it. */
export const SEEN_KEY = 'pv:whats-new:seen';

/** Remembers the answer for the session too, so blocked or full storage cannot bring the card back. */
@Injectable({ providedIn: 'root' })
export class WhatsNewSeen {
  private marked = false;

  read(): string | null {
    return this.marked ? APP_VERSION : safeGet(SEEN_KEY);
  }

  mark(): void {
    this.marked = true;
    safeSet(SEEN_KEY, APP_VERSION);
  }
}
