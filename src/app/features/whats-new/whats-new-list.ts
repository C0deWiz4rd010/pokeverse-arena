import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { NOTES } from './notes';

/** Every release note, folded away at the end of the settings page. */
@Component({
  selector: 'pv-whats-new-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <details #box id="whats-new" [open]="asked">
      <summary #head>
        <h2>{{ "What's new" | t }}</h2>
        <span class="sub">{{ 'What changed in the game' | t }}</span>
      </summary>
      @for (n of notes(); track n.version) {
        <article>
          <h3>
            {{ 'Version {0}' | t: [n.version] }}
            <time [attr.datetime]="n.date">{{ n.day }}</time>
          </h3>
          <ul>
            @for (line of n.lines; track line) {
              <li>{{ line }}</li>
            }
          </ul>
        </article>
      }
    </details>
  `,
  styles: `
    :host {
      display: block;
    }
    details {
      margin-top: 1.2rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    summary {
      scroll-margin-top: 6rem;
      min-height: 44px;
      padding: 0.8rem 1rem;
      cursor: pointer;
    }
    h2 {
      display: inline;
      margin: 0;
      font-size: 1rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .sub {
      display: block;
      color: var(--text-dim);
      font-size: 0.85rem;
    }
    article {
      padding: 0 1rem 0.4rem;
    }
    h3 {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.2rem 0.6rem;
      margin: 0.6rem 0 0.3rem;
      font-size: 0.95rem;
    }
    time {
      color: var(--text-dim);
      font-size: 0.8rem;
      font-weight: 400;
    }
    ul {
      margin: 0 0 0.6rem;
      padding-left: 1.2rem;
    }
    li {
      margin-bottom: 0.3rem;
      overflow-wrap: break-word;
    }
  `,
})
export class WhatsNewListComponent {
  private readonly i18n = inject(I18nService);
  /** "Read all" on the home card arrives with the fragment and wants the list open. */
  protected readonly asked =
    inject(ActivatedRoute, { optional: true })?.snapshot.fragment === 'whats-new';
  private readonly head = viewChild.required<ElementRef<HTMLElement>>('head');

  protected readonly notes = computed(() => {
    const german = this.i18n.isGerman();
    const format = new Intl.DateTimeFormat(this.i18n.intlLocale(), {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
    return NOTES.map((n) => ({
      version: n.version,
      date: n.date,
      day: format.format(new Date(n.date)),
      lines: german ? n.de : n.en,
    }));
  });

  constructor() {
    afterNextRender(() => {
      if (!this.asked) return;
      // One task later: the route focus moves to the page heading after the same render.
      setTimeout(() => {
        const head = this.head().nativeElement;
        head.scrollIntoView?.({ block: 'start' });
        head.focus({ preventScroll: true });
      });
    });
  }
}
