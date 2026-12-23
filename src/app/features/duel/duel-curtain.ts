import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { ModalDirective } from '../../core/ui/modal/modal';

/**
 * The opaque screen between two players. It is told nothing about what has been chosen, and
 * Escape does not open it: the way out is "End duel".
 */
@Component({
  selector: 'pv-duel-curtain',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, ModalDirective],
  template: `
    <div
      class="curtain"
      role="dialog"
      aria-labelledby="pv-curtain-title"
      aria-describedby="pv-curtain-text pv-curtain-state"
      pvModal
    >
      <span class="mark" aria-hidden="true"><pv-icon name="swords" /></span>
      <h2 id="pv-curtain-title">{{ 'Pass the device to {0}' | t: [name()] }}</h2>
      <p id="pv-curtain-text">{{ '{0}, look away now.' | t: [other()] }}</p>
      <p id="pv-curtain-state" class="state">{{ 'Turn {0}' | t: [turn()] }} · <ng-content /></p>
      <button
        class="btn btn-primary open"
        type="button"
        data-autofocus
        (keydown)="holdStill($event)"
        (click)="opened.emit()"
      >
        {{ 'I am {0}: show my choices' | t: [name()] }}
      </button>
      <button class="btn ghost end" type="button" (click)="ended.emit()">
        {{ 'End duel' | t }}
      </button>
    </div>
  `,
  styles: `
    .curtain {
      position: fixed;
      inset: 0;
      z-index: var(--z-modal);
      display: flex;
      flex-direction: column;
      align-items: center;
      /* auto margins below centre it, and it still scrolls from the top when it is too tall */
      gap: 0.75rem;
      padding: max(1.25rem, var(--safe-top)) 1rem max(1.25rem, var(--safe-bottom));
      overflow-y: auto;
      text-align: center;
      background: var(--bg);
    }
    .mark {
      margin-top: auto;
      font-size: 3rem;
      color: var(--accent);
    }
    h2,
    p {
      margin: 0;
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    h2 {
      font-size: var(--fs-xl);
    }
    .state {
      color: var(--text-dim);
      font-variant-numeric: tabular-nums;
    }
    .open {
      min-height: 3.5rem;
      max-width: min(100%, 26rem);
      margin-top: 0.75rem;
      font-size: 1.05rem;
      overflow-wrap: anywhere;
    }
    .end {
      min-height: var(--tap);
      margin-bottom: auto;
    }
  `,
})
export class DuelCurtainComponent {
  /** Who gets the device. */
  readonly name = input.required<string>();
  readonly other = input.required<string>();
  readonly turn = input.required<number>();

  readonly opened = output<void>();
  readonly ended = output<void>();

  /** Enter held down since "Lock in" must not open the other player's choices. */
  protected holdStill(event: KeyboardEvent): void {
    if (event.repeat) event.preventDefault();
  }
}
