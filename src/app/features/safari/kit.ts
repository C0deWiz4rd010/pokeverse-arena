/**
 * The equipment that the stars have brought. It stands above the regions, so nobody starts without
 * knowing about it: the names always, what each piece does when opened.
 */
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { KIT } from '../../game/modes/safari/risk';
import { SafariGlyphComponent } from './glyph';
import { KIT_LOOK } from './kit-look';
import { SafariService } from './safari.service';

@Component({
  selector: 'pv-safari-kit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SafariGlyphComponent],
  // The gamepad finds only what has a tabindex.
  template: `
    <details>
      <summary tabindex="0">
        <strong>{{ 'Your equipment for {0} stars' | t: [safari.meta().stars] }}</strong
        >&ngsp;
        <span class="pieces">
          @for (item of own(); track item) {
            <span><pv-safari-glyph [name]="look[item].glyph" /> {{ names[item] | t }}</span
            >&ngsp;
          }
        </span>
      </summary>
      <ul>
        @for (item of own(); track item) {
          <li>
            <span class="sign"><pv-safari-glyph [name]="look[item].glyph" /></span>
            <span>
              <strong>{{ names[item] | t }}</strong
              >&ngsp;<small>{{ look[item].text | t }}</small>
            </span>
          </li>
        }
      </ul>
      <p>{{ 'In the Daily Safari everybody starts without equipment.' | t }}</p>
    </details>
  `,
  styles: `
    :host {
      display: block;
    }
    details {
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    summary {
      position: relative;
      display: grid;
      align-content: center;
      gap: 0.2rem;
      min-height: var(--tap);
      padding: var(--space-2) 2.25rem var(--space-2) var(--space-3);
      font-size: var(--fs-sm);
      line-height: 1.25;
      list-style: none;
      cursor: pointer;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    summary::after {
      position: absolute;
      top: var(--space-2);
      right: var(--space-3);
      content: '\\25BE';
      content: '\\25BE' / '';
    }
    details[open] summary::after {
      content: '\\25B4';
      content: '\\25B4' / '';
    }
    /* Opened, the list below says it with more words. */
    details[open] .pieces {
      display: none;
    }
    .pieces {
      display: flex;
      flex-wrap: wrap;
      gap: 0.1rem var(--space-3);
      font-size: var(--fs-xs);
    }
    .pieces span {
      display: inline-flex;
      align-items: center;
      gap: 0.3em;
    }
    pv-safari-glyph {
      color: var(--accent-3);
    }
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr));
      gap: var(--space-2) var(--space-3);
      margin: 0;
      padding: 0 var(--space-3);
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--fs-sm);
      line-height: 1.25;
    }
    li strong,
    small {
      display: block;
    }
    .sign {
      display: grid;
      flex: none;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--accent-3) 16%, transparent);
      font-size: 1.2rem;
    }
    small,
    p {
      color: var(--text-dim);
      font-size: var(--fs-xs);
    }
    p {
      margin: 0;
      padding: var(--space-2) var(--space-3) var(--space-3);
    }
  `,
})
export class SafariKitComponent {
  protected readonly safari = inject(SafariService);

  protected readonly names = SAFARI_NAMES.kit;
  protected readonly look = KIT_LOOK;
  protected readonly own = computed(() => KIT.slice(0, this.safari.kit()));
}
