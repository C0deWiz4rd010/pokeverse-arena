import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { StateComponent } from '../../core/ui/state/state';
import { TeamPreviewComponent } from './team-preview';
import { TeamReader, type ReadFailure, type ReadTeam } from './team-reader';

/** What somebody sees who opens a shared team link. */
@Component({
  selector: 'pv-team-preview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, PageHeaderComponent, StateComponent, TeamPreviewComponent],
  template: `
    <section class="container">
      <pv-page-header icon="upload" [title]="'Shared team' | t" />
      @if (result(); as r) {
        @if (r.ok) {
          <div class="glass card">
            <pv-team-preview class="wide" [read]="r" (closed)="leave()" />
          </div>
        } @else {
          <pv-state
            kind="error"
            [title]="r.error"
            [actionLabel]="r.retry ? 'Try again' : ''"
            (action)="load(code())"
          />
          <p class="back">
            <a class="btn ghost" routerLink="/team-builder">{{ 'Team Builder' | t }}</a>
          </p>
        }
      } @else {
        <pv-state kind="loading" />
      }
    </section>
  `,
  styles: `
    section {
      padding: 1rem 0 3rem;
    }
    .card {
      padding: 1rem;
      border-radius: var(--radius);
    }
    .back {
      margin: 1rem 0 0;
      text-align: center;
    }
    .back .btn {
      min-height: var(--tap);
    }
  `,
})
export class TeamPreviewPageComponent {
  /** The `:code` of the route; untrusted. */
  readonly code = input('');

  private readonly reader = inject(TeamReader);
  private readonly router = inject(Router);

  protected readonly result = signal<ReadTeam | ReadFailure | null>(null);
  private run = 0;

  constructor() {
    // Another link opened in the same tab only changes the code.
    effect(() => {
      const code = this.code();
      untracked(() => void this.load(code));
    });
  }

  protected async load(code: string): Promise<void> {
    const own = ++this.run;
    this.result.set(null);
    const result = await this.reader.code(code);
    if (own === this.run) this.result.set(result);
  }

  /** Back must not lead to a preview that was already answered. */
  protected leave(): void {
    void this.router.navigate(['/team-builder'], { replaceUrl: true });
  }
}
