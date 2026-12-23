import { Injectable, inject, signal } from '@angular/core';
import { SaveService } from '../../core/storage/save.service';
import { SEALS_KEY, earnSeals, parseSeals, type PactId, type SealMode } from '../../game/run/pacts';

/** The seals earned so far, shared by both modes that have pacts. */
@Injectable({ providedIn: 'root' })
export class SealStore {
  private readonly save = inject(SaveService);
  readonly earned = signal<readonly string[]>(this.read());

  constructor() {
    this.save.onExternalChange(SEALS_KEY, () => this.earned.set(this.read()));
  }

  earn(mode: SealMode, pacts: readonly PactId[], milestone: number): void {
    const earned = this.read();
    const next = earnSeals(earned, mode, pacts, milestone);
    if (next === earned) return;
    this.save.write(SEALS_KEY, next);
    this.earned.set(next);
  }

  private read(): readonly string[] {
    return this.save.read<readonly string[]>(SEALS_KEY, [], (v) => parseSeals(v));
  }
}
