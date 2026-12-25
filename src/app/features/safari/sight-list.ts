/** The three most common species of a way: picture, name and points. */
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { spriteUrl } from '../../core/utils/dex';
import { SafariWords } from './safari-words';
import type { Sight } from './sights';

@Component({
  selector: 'pv-safari-sight-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <ul>
      @for (mon of sights(); track mon.id) {
        <li [class.known]="mon.known">
          <img [src]="sprite(mon.id)" alt="" width="96" height="96" />
          <span class="label">
            <span class="name">{{ words.species(mon.id) }}</span>
            <span class="points">
              {{ '{0} pts' | t: [mon.points] }}
              @if (mon.known) {
                <span class="half" aria-hidden="true">½</span>
                <span class="sr-only">{{ 'Caught already: half the points' | t }}</span>
              }
            </span>
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: var(--space-1);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      justify-items: center;
      min-width: 0;
      font-size: var(--fs-xs);
      line-height: 1.2;
      text-align: center;
    }
    img {
      width: var(--sprite, 64px);
      height: var(--sprite, 64px);
      image-rendering: pixelated;
    }
    .label {
      position: relative;
      display: var(--names, grid);
      margin-top: var(--overlap, 0);
      max-width: 100%;
      padding: 0 0.35rem 1px;
      border-radius: 6px;
      background: var(--label, none);
    }
    .name {
      font-weight: 700;
      overflow-wrap: anywhere;
      hyphens: auto;
    }
    /* Too narrow for three side by side. */
    @container (max-width: 12rem) {
      ul {
        grid-template-columns: minmax(0, 1fr);
        gap: 0;
      }
      li {
        grid-template-columns: 2.75rem minmax(0, 1fr);
        align-items: center;
        justify-items: start;
        text-align: left;
      }
      img {
        width: 2.75rem;
        height: 2.75rem;
      }
      .label {
        margin-top: 0;
      }
    }
    .points {
      font-variant-numeric: tabular-nums;
    }
    .half {
      font-weight: 800;
    }
    .known img {
      opacity: 0.7;
    }
  `,
})
export class SafariSightListComponent {
  readonly sights = input.required<readonly Sight[]>();
  protected readonly words = inject(SafariWords);
  protected readonly sprite = (id: number): string => spriteUrl(id);
}
