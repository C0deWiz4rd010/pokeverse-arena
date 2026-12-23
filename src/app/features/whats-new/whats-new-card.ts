import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { APP_VERSION } from '../../core/version';
import { isVersion, unseenNotes, type ReleaseNote } from '../../game/news/whats-new';
import { NOTES } from './notes';
import { WhatsNewSeen } from './seen';

/** One quiet card on the home page after an update; no dialog and no focus stealing. */
@Component({
  selector: 'pv-whats-new-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, IconComponent],
  template: `
    @if (notes().length) {
      <section class="glass card" aria-labelledby="pv-whats-new-title">
        <h2 id="pv-whats-new-title"><pv-icon name="sparkles" /> {{ "What's new" | t }}</h2>
        <ul>
          @for (n of notes(); track n.version) {
            @for (line of i18n.isGerman() ? n.de : n.en; track line) {
              <li>{{ line }}</li>
            }
          }
        </ul>
        <div class="actions">
          <button type="button" class="btn btn-primary got" (click)="dismiss()">
            {{ 'Got it' | t }}
          </button>
          <a class="btn all" routerLink="/settings" fragment="whats-new" (click)="markSeen()">{{
            'Read all' | t
          }}</a>
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      max-width: 720px;
      margin: 0.75rem auto 0;
      padding: 1rem 1.1rem;
      text-align: left;
    }
    h2 {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0 0 0.6rem;
      font-size: 1.1rem;
    }
    ul {
      margin: 0 0 0.9rem;
      padding-left: 1.2rem;
    }
    li {
      margin-bottom: 0.3rem;
      overflow-wrap: break-word;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.6rem;
    }
    .btn {
      min-height: 44px;
    }
  `,
})
export class WhatsNewCardComponent {
  protected readonly i18n = inject(I18nService);
  private readonly document = inject(DOCUMENT);
  private readonly store = inject(WhatsNewSeen);
  protected readonly notes = signal<readonly ReleaseNote[]>([]);

  constructor() {
    const seen = this.store.read();
    // No usable value: a new player, or the first start with this feature. Say nothing.
    if (!isVersion(seen)) this.markSeen();
    else this.notes.set(unseenNotes(NOTES, seen, APP_VERSION));
  }

  protected markSeen(): void {
    this.store.mark();
  }

  protected dismiss(): void {
    this.markSeen();
    // The button disappears with the card, so hand the focus to the page first.
    this.document.getElementById('main-content')?.focus({ preventScroll: true });
    this.notes.set([]);
  }
}
