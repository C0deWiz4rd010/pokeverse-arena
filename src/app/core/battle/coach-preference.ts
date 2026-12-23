import { safeGet, safeSet } from '../storage/safe-storage';

/** Whether the battle coach looks at lost matches; on until switched off. */
export const COACH_KEY = 'pv:battle:coach';

export function coachOn(): boolean {
  return safeGet(COACH_KEY) !== 'off';
}

export function setCoachOn(on: boolean): void {
  safeSet(COACH_KEY, on ? 'on' : 'off');
}
