/** The frame of the dialogs of Dex Poker: a heading, content that scrolls, and buttons below it. */
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { ModalDirective } from '../../core/ui/modal/modal';

/**
 * Inputs: `title`, translated; `reading` = nothing in the content takes the focus, so the content
 * itself does, or the keyboard could not scroll it. Output: `closed`. Buttons with the attribute
 * `foot` stay in sight at the bottom.
 */
@Component({
  selector: 'pv-poker-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, ModalDirective, TranslatePipe],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="poker-dialog"
      pvModal
      (pvModalClose)="closed.emit()"
    >
      <div class="backdrop" role="presentation" (click)="closed.emit()"></div>
      <div class="panel">
        <header>
          <h2 id="poker-dialog">{{ title() }}</h2>
          <button class="btn" type="button" [attr.aria-label]="'Close' | t" (click)="closed.emit()">
            <pv-icon name="x" />
          </button>
        </header>
        <div
          class="content"
          [attr.tabindex]="reading() ? 0 : null"
          [attr.role]="reading() ? 'group' : null"
          [attr.aria-labelledby]="reading() ? 'poker-dialog' : null"
        >
          <ng-content />
        </div>
        <div class="foot"><ng-content select="[foot]" /></div>
      </div>
    </div>
  `,
  styles: `
    .layer {
      position: fixed;
      inset: 0;
      z-index: var(--z-modal);
      display: grid;
      place-items: center;
      padding: max(var(--space-2), var(--safe-top)) max(var(--space-2), var(--safe-right))
        max(var(--space-2), var(--safe-bottom)) max(var(--space-2), var(--safe-left));
    }
    .backdrop {
      position: absolute;
      inset: 0;
      background: rgba(5, 6, 15, 0.78);
    }
    .panel {
      position: relative;
      display: flex;
      flex-direction: column;
      width: min(38rem, 100%);
      max-height: 100%;
      min-height: 0;
      overflow: hidden;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius);
      background: var(--surface-solid);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-3);
      border-bottom: 1px solid var(--glass-border);
    }
    h2 {
      min-width: 0;
      margin: 0;
      overflow-wrap: anywhere;
      font-size: var(--fs-lg);
      line-height: 1.2;
    }
    header .btn {
      flex: none;
      width: var(--tap);
      min-height: var(--tap);
      padding: 0;
    }
    .content {
      flex: 1 1 auto;
      min-height: 0;
      padding: var(--space-3);
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .content:focus-visible {
      outline-offset: -3px;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-3);
      border-top: 1px solid var(--glass-border);
    }
    .foot:empty {
      display: none;
    }
    @media (max-height: 480px) and (orientation: landscape) {
      header {
        padding-block: 2px;
      }
      .content {
        padding-block: var(--space-2);
      }
    }
  `,
})
export class PokerDialogComponent {
  readonly title = input.required<string>();
  readonly reading = input(false);
  readonly closed = output<void>();
}
