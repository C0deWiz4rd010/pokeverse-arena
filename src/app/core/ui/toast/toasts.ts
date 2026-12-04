import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from './toast.service';
import { IconComponent } from '../icon/icon';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Fixed bottom-right stack rendering the global {@link ToastService} queue. A plain toast
 * is one big dismiss button; a toast with an action is a panel with an action button and
 * its own dismiss button. Text reaches screen readers through the polite live region.
 */
@Component({
  selector: 'pv-toasts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  template: `
    <div class="sr-only" role="status" aria-live="polite" aria-atomic="false">
      @for (t of svc.toasts(); track t.id) {
        <p>
          {{ t.title | t }}
          @if (t.text) {
            . {{ t.text | t }}
          }
        </p>
      }
    </div>
    <div class="stack">
      @for (t of svc.toasts(); track t.id) {
        @if (t.action; as action) {
          <div
            class="toast glass has-action"
            [class.achievement]="t.kind === 'achievement'"
            [class.error]="t.kind === 'error'"
            (mouseenter)="svc.pause(t.id)"
            (mouseleave)="svc.resume(t.id)"
            (focusin)="svc.pause(t.id)"
            (focusout)="svc.resume(t.id)"
          >
            <span class="t-icon" aria-hidden="true"><pv-icon [name]="t.icon" /></span>
            <span class="t-body" aria-hidden="true">
              <strong>{{ t.title | t }}</strong>
              @if (t.text) {
                <span class="t-text">{{ t.text | t }}</span>
              }
            </span>
            <button type="button" class="t-action" (click)="svc.act(t.id)">
              {{ action.label | t }}
            </button>
            <button
              type="button"
              class="t-close"
              (click)="svc.dismiss(t.id)"
              [attr.title]="'Dismiss' | t"
              [attr.aria-label]="'Dismiss' | t"
            >
              <pv-icon name="x" />
            </button>
          </div>
        } @else {
          <button
            type="button"
            class="toast glass"
            [class.achievement]="t.kind === 'achievement'"
            [class.error]="t.kind === 'error'"
            (click)="svc.dismiss(t.id)"
            (mouseenter)="svc.pause(t.id)"
            (mouseleave)="svc.resume(t.id)"
            (focus)="svc.pause(t.id)"
            (blur)="svc.resume(t.id)"
            [attr.title]="'Dismiss' | t"
            [attr.aria-label]="'Dismiss' | t"
          >
            <span class="t-icon" aria-hidden="true"><pv-icon [name]="t.icon" /></span>
            <span class="t-body" aria-hidden="true">
              <strong>{{ t.title | t }}</strong>
              @if (t.text) {
                <span class="t-text">{{ t.text | t }}</span>
              }
            </span>
          </button>
        }
      }
    </div>
  `,
  styleUrl: './toasts.scss',
})
export class ToastsComponent {
  protected readonly svc = inject(ToastService);
}
