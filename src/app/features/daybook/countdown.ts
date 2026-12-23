import { DestroyRef, Signal, computed, inject, signal } from '@angular/core';

const TICK_MS = 15_000;

/** Time until the next page (the next UTC midnight). Call in an injection context. */
export function injectCountdown(): Signal<{ hours: number; minutes: number }> {
  const now = signal(Date.now());
  const timer = setInterval(() => now.set(Date.now()), TICK_MS);
  inject(DestroyRef).onDestroy(() => clearInterval(timer));
  return computed(() => {
    const next = new Date(now());
    next.setUTCHours(24, 0, 0, 0);
    const left = Math.ceil((next.getTime() - now()) / 60_000);
    return { hours: Math.floor(left / 60), minutes: left % 60 };
  });
}
