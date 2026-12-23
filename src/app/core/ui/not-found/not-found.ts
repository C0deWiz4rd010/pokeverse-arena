import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IconComponent } from '../icon/icon';
import { PageHeaderComponent } from '../page-header/page-header';
import { TranslatePipe } from '../../i18n/translate.pipe';

/**
 * Shown for any URL no route matches (typos, stale shortcuts, old shared links) instead
 * of silently redirecting to Home. The address stays as typed, so it can be corrected.
 */
@Component({
  selector: 'pv-not-found',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, IconComponent, PageHeaderComponent],
  template: `
    <section class="container nf">
      <pv-page-header
        icon="map"
        [title]="'Page not found'"
        [subtitle]="
          'This page does not exist (anymore). Check the address or jump back in below.' | t
        "
      />
      <div class="card glass">
        <p class="path">
          {{ 'You tried to open' | t }} <code>{{ path }}</code>
        </p>
        <div class="actions">
          <a class="btn btn-primary" routerLink="/">
            <pv-icon name="home" /> {{ 'Back to Home' | t }}
          </a>
          <a class="btn btn-ghost" routerLink="/pokedex">
            <pv-icon name="book" /> {{ 'Open the Pokédex' | t }}
          </a>
        </div>
      </div>
    </section>
  `,
  styles: `
    .nf {
      padding-block: var(--space-6) var(--space-7);
    }
    .card {
      display: grid;
      justify-items: center;
      gap: var(--space-4);
      max-width: 34rem;
      margin-inline: auto;
      padding: var(--space-5) var(--space-4);
      text-align: center;
    }
    .path {
      margin: 0;
      color: var(--text-dim);
      font-size: var(--fs-sm);
      overflow-wrap: anywhere;
    }
    code {
      padding: 0.1rem 0.4rem;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: var(--text);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: var(--space-2);
    }
  `,
})
export class NotFoundComponent {
  /** The unmatched address, as the router consumed it (the wildcard route takes every segment). */
  protected readonly path =
    '/' +
    inject(ActivatedRoute)
      .snapshot.url.map((s) => s.path)
      .join('/');
}
