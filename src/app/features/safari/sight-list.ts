/**
 * Pokémon side by side with picture, name and points: the most common ones of a way, or through the
 * binoculars the next one of each way.
 */
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { spriteUrl } from '../../core/utils/dex';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import { SafariWords } from './safari-words';
import type { Sight } from './sights';

@Component({
  selector: 'pv-safari-sight-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <ul [style.--columns]="sights().length">
      @for (mon of sights(); track mon.way ?? mon.id) {
        <li [class.known]="mon.known">
          <img [src]="sprite(mon.id)" alt="" width="96" height="96" />
          <span class="label">
            @if (mon.way) {
              <span class="way">{{ ways[mon.way] | t }}</span
              >&ngsp;
            }
            <span class="name">{{ words.species(mon.id) }}</span
            >&ngsp;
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
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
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
    .way {
      color: var(--accent);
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
      display: var(--points, block);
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
  protected readonly ways = SAFARI_NAMES.way;
  protected readonly words = inject(SafariWords);
  protected readonly sprite = (id: number): string => spriteUrl(id);
}
