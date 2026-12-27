import { Injectable, computed, inject, signal } from '@angular/core';
import { HapticsService } from '../../../core/haptics/haptics.service';
import { SaveService } from '../../../core/storage/save.service';
import type { Assist } from '../../../game/rift/types';
import { DEFAULT_OPTIONS, asRiftOptions, type RiftOptions } from './options';

export const OPTIONS_KEY = 'rift:options';

/** The options of Rift Hunter as they are now, and saved on this device with every change. */
@Injectable({ providedIn: 'root' })
export class RiftOptionsService {
  private readonly save = inject(SaveService);
  private readonly haptics = inject(HapticsService);
  private readonly chosen = signal(this.load());

  readonly all = this.chosen.asReadonly();
  /** The part that the rules of the game know about. */
  readonly help = computed((): Assist => {
    const { tempo, warnPct, damagePct } = this.chosen();
    return { tempo, warnPct, damagePct };
  });
  readonly calm = computed(() => this.chosen().calm ?? this.haptics.reducedMotion());
  /** Whether this device can vibrate at all. */
  readonly canBuzz = this.haptics.supported;
  readonly buzz = computed(() => this.canBuzz && (this.chosen().buzz ?? this.haptics.enabled()));

  constructor() {
    this.save.onExternalChange(OPTIONS_KEY, () => this.chosen.set(this.load()));
  }

  set(change: Partial<RiftOptions>): void {
    this.chosen.update((old) => ({ ...old, ...change }));
    this.save.write(OPTIONS_KEY, this.chosen());
  }

  /** What you can see and set there; what you have learnt and the level of your runs stay. */
  reset(): void {
    const { taught, risk } = this.chosen();
    this.set({ ...DEFAULT_OPTIONS, taught, risk });
  }

  private load(): RiftOptions {
    return this.save.read(OPTIONS_KEY, DEFAULT_OPTIONS, asRiftOptions);
  }
}
