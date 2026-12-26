/** One Pokémon as a playing card. Only the picture of it: words for the ears and what it does belong around it. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { Trait } from '../../core/api/trait-index';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { baseChips } from '../../game/modes/poker/score';
import type { Feature } from '../../game/modes/poker/types';
import { PokerWords } from './poker-words';
import { PAINT, PokerSignComponent, tintOf } from './sign';

/** A group this card belongs to: with its letter on the table, else with its sign. */
export interface CardTag {
  readonly feature: Feature;
  readonly word: string;
  readonly letter?: string;
}

/**
 * Inputs: `mon`; `value` = the chips it brings now, if charms or a boss change it; `cut` = the boss
 * takes chips from it, which the value alone does not show when a charm adds some; `tags` = the
 * groups to mark on it; `picked` = lies on the table to be played.
 */
@Component({
  selector: 'pv-poker-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PokerSignComponent],
  host: { '[style.--tint]': 'tint()', '[class.picked]': 'picked()' },
  template: `
    <span class="top">
      <b [class.up]="chips() > own()" [class.down]="chips() < own()">{{ chips() }}</b>
      <span class="types">
        @for (type of mon().types; track type) {
          <pv-poker-sign feature="type" [word]="type" />
        }
      </span>
    </span>
    <img [src]="sprite()" alt="" width="96" height="96" draggable="false" />
    <span class="tags">
      @for (tag of tags(); track tag.feature + tag.word) {
        <span class="tag" [attr.data-letter]="tag.letter" [style.--tint]="tagTint(tag)">
          @if (tag.letter) {
            {{ tag.letter }}
          } @else {
            <pv-poker-sign [feature]="tag.feature" [word]="tag.word" />
          }
        </span>
      }
    </span>
    <span class="name">{{ words.species(mon().id) }}</span>
    @if (cut()) {
      <span class="cut"><pv-icon name="crown" /></span>
    }
    @if (picked()) {
      <span class="check"><pv-icon name="check" [strokeWidth]="3.5" /></span>
    }
  `,
  styleUrl: './hand-card.scss',
})
export class PokerCardComponent {
  protected readonly words = inject(PokerWords);

  readonly mon = input.required<Trait>();
  readonly value = input<number | null>(null);
  readonly tags = input<readonly CardTag[]>([]);
  readonly cut = input(false);
  readonly picked = input(false);

  protected readonly own = computed(() => baseChips(this.mon()));
  protected readonly chips = computed(() => this.value() ?? this.own());
  protected readonly sprite = computed(() => spriteUrl(this.mon().id));
  protected readonly tint = computed(() => PAINT[this.mon().color] ?? 'var(--glass-border)');
  protected readonly tagTint = ({ feature, word }: CardTag): string => tintOf(feature, word);
}
