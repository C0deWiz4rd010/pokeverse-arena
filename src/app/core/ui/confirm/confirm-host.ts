import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ConfirmService } from './confirm.service';
import { ModalDirective } from '../modal/modal';
import { TranslatePipe } from '../../i18n/translate.pipe';

/** Renders the pending {@link ConfirmService} question. Mounted once in the app shell. */
@Component({
  selector: 'pv-confirm-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ModalDirective, TranslatePipe],
  template: `
    @if (svc.current(); as c) {
      <div
        class="layer"
        role="alertdialog"
        aria-labelledby="pv-confirm-title"
        [attr.aria-describedby]="c.text ? 'pv-confirm-text' : null"
        pvModal
        (pvModalClose)="svc.answer(false)"
      >
        <div class="backdrop" role="presentation" (click)="svc.answer(false)"></div>
        <div class="panel glass">
          <h2 id="pv-confirm-title">{{ c.title | t: c.params ?? [] }}</h2>
          @if (c.text) {
            <p id="pv-confirm-text">{{ c.text | t: c.params ?? [] }}</p>
          }
          <div class="actions">
            <button
              type="button"
              class="btn ghost"
              [attr.data-autofocus]="c.danger ? '' : null"
              (click)="svc.answer(false)"
            >
              {{ c.cancel ?? 'Cancel' | t }}
            </button>
            <button
              type="button"
              class="btn confirm"
              [class.danger]="c.danger"
              [attr.data-autofocus]="c.danger ? null : ''"
              (click)="svc.answer(true)"
            >
              {{ c.confirm ?? 'Confirm' | t }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .layer {
      position: fixed;
      inset: 0;
      z-index: var(--z-confirm);
      display: grid;
      place-items: center;
      padding: 1rem;
    }
    .backdrop {
      position: absolute;
      inset: 0;
      background: rgba(5, 6, 15, 0.72);
    }
    .panel {
      position: relative;
      width: min(26rem, 100%);
      /* Large text on a low screen: the question scrolls, so both answers can be reached. */
      max-height: calc(100dvh - 2rem);
      overflow-y: auto;
      padding: 1.25rem 1.25rem 1rem;
      border-radius: var(--radius);
      background: var(--surface-solid);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    }
    h2 {
      margin: 0 0 0.5rem;
      font-size: 1.15rem;
    }
    p {
      margin: 0 0 1rem;
      color: var(--text-dim);
      line-height: 1.5;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.5rem;
    }
    .actions .btn {
      min-height: 2.75rem;
    }
    .btn.confirm {
      background: var(--accent);
      color: #0b0a1f;
      border-color: transparent;
      font-weight: 600;
    }
    .btn.confirm.danger {
      background: var(--danger);
      color: #1a0006;
    }
  `,
})
export class ConfirmHostComponent {
  protected readonly svc = inject(ConfirmService);
}
