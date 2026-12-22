import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { SaveService } from '../storage/save.service';
import { asBoolean } from '../storage/guards';

/** Named vibration patterns (ms on/off), tuned to feel purposeful not noisy. */
const PATTERNS = {
  tap: [8],
  select: [12],
  success: [14, 40, 26],
  error: [30, 50, 30],
  impact: [22],
  heavy: [40],
} as const;

export type HapticPattern = keyof typeof PATTERNS;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * Thin wrapper over the Vibration API. Fires only when the device supports it and haptics are
 * enabled. "Reduce motion" only changes the *default*: without an explicit choice haptics are
 * off for those users, but switching them on in the settings really vibrates — so the switch
 * always tells the truth (core-22). The OS setting is followed live while no choice is stored.
 */
@Injectable({ providedIn: 'root' })
export class HapticsService {
  private readonly save = inject(SaveService);
  private readonly key = 'haptics-enabled';

  private readonly canVibrate =
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';

  /** The OS "reduce motion" preference, kept live. */
  readonly reducedMotion = signal(false);
  /** The trainer's explicit choice; `null` = never chosen (follow the reduced-motion default). */
  private readonly choice = signal<boolean | null>(
    this.save.read<boolean | null>(this.key, null, asBoolean),
  );

  /** Whether haptics fire — what the settings switch shows. */
  readonly enabled = computed(() => this.choice() ?? !this.reducedMotion());
  /**
   * True while haptics are off only because "reduce motion" is on and nothing was chosen yet —
   * the settings can explain that the switch turns them on anyway.
   */
  readonly offByReducedMotion = computed(() => this.choice() === null && this.reducedMotion());

  /** Whether this device exposes the Vibration API at all (for hiding the UI). */
  readonly supported = this.canVibrate;

  constructor() {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(REDUCED_MOTION);
    this.reducedMotion.set(!!query?.matches);
    if (typeof query?.addEventListener !== 'function') return;
    const onChange = (e: MediaQueryListEvent): void => this.reducedMotion.set(e.matches);
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
  }

  fire(pattern: HapticPattern): void {
    if (!this.canVibrate || !this.enabled()) return;
    try {
      navigator.vibrate(PATTERNS[pattern] as unknown as number[]);
    } catch {
      /* some browsers throw on gesture-less vibrate — safe to ignore */
    }
  }

  setEnabled(on: boolean): void {
    this.choice.set(on);
    this.save.write(this.key, on);
    if (on) this.fire('tap');
  }

  toggle(): void {
    this.setEnabled(!this.enabled());
  }
}
