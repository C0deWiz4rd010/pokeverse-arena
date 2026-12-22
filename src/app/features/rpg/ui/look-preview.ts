import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { FaceComponent } from './face';
import { WalkerComponent } from './walker';

const TURN = ['down', 'right', 'up', 'left'] as const;
const TURN_MS = 1800;

const reducedMotion = (): boolean =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The large live picture of a look: portrait beside the walking figure, which turns through all four
 * directions. "Turn" takes over by hand (and is the only way to turn with reduced motion).
 */
@Component({
  selector: 'pv-look-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, FaceComponent, WalkerComponent],
  template: `
    <pv-face [look]="look()" />
    <span class="floor"><pv-walker [look]="look()" [facing]="facing()" /></span>
    <button type="button" class="turn" [attr.aria-label]="'Turn the figure' | t" [title]="'Turn the figure' | t" (click)="turnByHand()">
      <span aria-hidden="true">⟳</span>
    </button>
  `,
  styles: `
    :host {
      display: flex;
      align-items: stretch;
      justify-content: center;
      gap: 0.5rem;
      position: relative;
      min-width: 0;
    }
    pv-face,
    .floor {
      border-radius: var(--radius-sm);
      border: 2px solid color-mix(in srgb, var(--accent-3) 55%, var(--glass-border));
      box-sizing: content-box;
    }
    pv-face {
      --face: var(--preview, 9rem);
      background-color: color-mix(in srgb, var(--accent) 14%, #0b0a1f);
    }
    .floor {
      display: grid;
      place-items: center;
      width: var(--preview, 9rem);
      height: var(--preview, 9rem);
      background:
        radial-gradient(30% 8% at 50% 84%, rgba(0, 0, 0, 0.45), transparent 100%),
        linear-gradient(180deg, #2b3f73 0 64%, #3f7d4c 64%);
    }
    pv-walker { --walker: calc(var(--preview, 9rem) * 0.58); }
    .turn {
      appearance: none;
      cursor: pointer;
      position: absolute;
      right: max(0px, calc(50% - var(--preview, 9rem) - 0.25rem - 2px));
      bottom: 0;
      width: 44px;
      height: 44px;
      font: inherit;
      font-size: 1.3rem;
      line-height: 1;
      color: #fff;
      border: 0;
      border-radius: var(--radius-sm);
      background: rgba(11, 10, 31, 0.6);
    }
  `,
})
export class LookPreviewComponent {
  readonly look = input.required<TrainerLook>();
  protected readonly facing = signal<(typeof TURN)[number]>('down');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (!reducedMotion()) this.timer = setInterval(() => this.turn(), TURN_MS);
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected turnByHand(): void {
    this.stop();
    this.turn();
  }

  private turn(): void {
    this.facing.update((f) => TURN[(TURN.indexOf(f) + 1) % TURN.length]!);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
