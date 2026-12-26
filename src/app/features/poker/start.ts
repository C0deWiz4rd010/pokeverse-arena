/** The start page: the open run, the six decks, the rules by one example, and the record. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { DECKS, DECK_IDS } from '../../game/modes/poker/decks';
import { scoreHand } from '../../game/modes/poker/score';
import type { DeckId, HandCtx } from '../../game/modes/poker/types';
import { DECK_LOOK, EXAMPLE } from './deck-look';
import { focusTags } from './focus';
import { PokerCardComponent } from './hand-card';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import { PokerService } from './poker.service';
import { PokerSignComponent, tintOf } from './sign';

/** The first round, where only color and type count. */
const FIRST_ROUND: HandCtx = {
  round: 1,
  boss: null,
  charms: [],
  eggs: 0,
  first: true,
  last: false,
  prev: null,
  streak: 0,
};

/**
 * Inputs: `dealing` = the deck of a run that is being started; `offline` = the cards could not be
 * had for that; `blocked` = the run could not be saved. Outputs: `go`, `resume` (also to the result
 * of a run that is over), `reload`, and `shut` = a press on a deck that is not open yet.
 */
@Component({
  selector: 'pv-poker-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    LocaleNumberPipe,
    IconComponent,
    PokerCardComponent,
    PokerSignComponent,
  ],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class PokerStartComponent {
  protected readonly poker = inject(PokerService);
  protected readonly words = inject(PokerWords);
  private readonly traits = inject(PokerAssets).traits;

  readonly dealing = input<DeckId | null>(null);
  readonly offline = input(false);
  readonly blocked = input(false);
  readonly go = output<DeckId>();
  readonly shut = output<DeckId>();
  readonly resume = output<void>();
  readonly reload = output<void>();

  protected readonly decks = computed(() => {
    const { rounds } = this.poker.meta();
    const traits = this.traits();
    return DECK_IDS.map((id) => {
      // What a deck is about: its color and its type.
      const tags = traits.length ? focusTags(DECKS[id].species, traits).slice(0, 2) : [];
      return {
        id,
        tags,
        tint: tags[0] ? tintOf(tags[0].feature, tags[0].word) : 'var(--accent)',
        sprites: DECK_LOOK[id].map((mon) => spriteUrl(mon)),
        missing: Math.max(0, DECKS[id].open - rounds),
      };
    });
  });

  /** Counted by the rules, so the example is always right. */
  protected readonly example = computed(() => {
    const traits = this.traits();
    if (!traits.length) return null;
    const mons = EXAMPLE.map((id) => traits[id - 1]!);
    return {
      cards: mons.map((mon) => ({ mon, tags: focusTags(EXAMPLE, traits).slice(0, 2) })),
      score: scoreHand(mons, FIRST_ROUND, traits),
    };
  });

  protected press(id: DeckId, missing: number): void {
    if (missing) this.shut.emit(id);
    else this.go.emit(id);
  }
}
