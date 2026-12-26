/** The sign of a group: a drop of paint, the symbol of a type, three forms, or an egg. */
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { typeColorVar } from '../../core/ui/format';
import { IconComponent } from '../../core/ui/icon/icon';
import { TYPE_ICONS } from '../../core/ui/icon/type-icons';
import { isPokemonType } from '../../core/utils/type-chart';
import type { Feature } from '../../game/modes/poker/types';

/** The colors of species, all light enough to be seen on the dark table. */
export const PAINT: Readonly<Record<string, string>> = {
  green: '#6ccf6a',
  red: '#ff6b61',
  blue: '#5aa2ff',
  white: '#f4f3ff',
  brown: '#c28a55',
  yellow: '#ffd84a',
  purple: '#b57bec',
  pink: '#ff9fd0',
  gray: '#a6a9bb',
  black: '#6d6890',
};

/** The colour that stands for a group; its word is always beside it. */
export function tintOf(feature: Feature, word: string): string {
  switch (feature) {
    case 'color':
      return PAINT[word] ?? 'var(--text-dim)';
    case 'type':
      return typeColorVar(word);
    case 'shape':
      return 'var(--accent)';
    case 'egg':
      return 'var(--accent-3)';
  }
}

/** Inputs: `feature` and `word` (slug) of the group. Only for the eyes. */
@Component({
  selector: 'pv-poker-sign',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  host: { 'aria-hidden': 'true', '[style.--tint]': 'tint()' },
  template: `
    @if (type(); as name) {
      <pv-icon [name]="name" />
    } @else if (feature() === 'egg') {
      <pv-icon name="egg" />
    } @else {
      <svg viewBox="0 0 24 24">
        @if (feature() === 'color') {
          <path class="full" d="M12 2.5C8 8 5 11.2 5 15a7 7 0 0 0 14 0c0-3.8-3-7-7-12.5Z" />
          <path class="shine" d="M8.5 15.5a3.5 3.5 0 0 0 3 3.2" />
        } @else {
          <path d="M8.3 10a.7.7 0 0 1-.6-1l3.7-6a.7.7 0 0 1 1.2 0l3.7 6a.7.7 0 0 1-.6 1Z" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <circle cx="17.5" cy="17.5" r="3.5" />
        }
      </svg>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      color: color-mix(in srgb, var(--tint) 75%, #fff);
    }
    svg {
      width: 1em;
      height: 1em;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .full {
      fill: var(--tint);
      stroke: color-mix(in srgb, var(--tint) 60%, #fff);
      stroke-width: 1.5;
    }
    .shine {
      stroke: rgba(255, 255, 255, 0.8);
    }
  `,
})
export class PokerSignComponent {
  readonly feature = input.required<Feature>();
  readonly word = input.required<string>();

  protected readonly tint = computed(() => tintOf(this.feature(), this.word()));
  protected readonly type = computed(() => {
    const word = this.word();
    return this.feature() === 'type' && isPokemonType(word) ? TYPE_ICONS[word] : null;
  });
}
