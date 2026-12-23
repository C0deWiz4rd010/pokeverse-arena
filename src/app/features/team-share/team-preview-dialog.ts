import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { ModalDirective } from '../../core/ui/modal/modal';
import { TeamPreviewComponent } from './team-preview';
import type { ReadTeam } from './team-reader';

/** The preview over the page, for text pasted into the app. */
@Component({
  selector: 'pv-team-preview-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, ModalDirective, TeamPreviewComponent],
  template: `
    <div
      class="layer"
      role="dialog"
      aria-labelledby="team-preview-title"
      pvModal
      (pvModalClose)="closed.emit(false)"
    >
      <div class="backdrop" role="presentation" (click)="closed.emit(false)"></div>
      <div class="panel">
        <header>
          <h2 id="team-preview-title" tabindex="-1" data-autofocus>{{ 'Team preview' | t }}</h2>
          <button
            class="btn ghost"
            type="button"
            [attr.aria-label]="'Close' | t"
            (click)="closed.emit(false)"
          >
            <pv-icon name="x" />
          </button>
        </header>
        <pv-team-preview [read]="read()" (closed)="closed.emit($event)" />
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
      padding: 0.75rem;
    }
    .backdrop {
      position: absolute;
      inset: 0;
      background: rgba(5, 6, 15, 0.72);
    }
    .panel {
      position: relative;
      width: min(46rem, 100%);
      max-height: calc(var(--dvh) * 100 - 1.5rem);
      overflow-y: auto;
      padding: 1rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius);
      background: var(--surface-solid);
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.8rem;
    }
    h2 {
      margin: 0;
      font-size: 1.2rem;
    }
    header .btn {
      min-width: var(--tap);
      min-height: var(--tap);
      padding: 0;
    }
  `,
})
export class TeamPreviewDialogComponent {
  readonly read = input.required<ReadTeam>();
  /** True when the team was taken over. */
  readonly closed = output<boolean>();
}
