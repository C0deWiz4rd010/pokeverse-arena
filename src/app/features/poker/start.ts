/**
 * The start page: the open run, today's scored one, six decks, the combo book, the rules by one
 * example, the record. The book comes with the first combo.
 */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { countBook } from '../../game/modes/poker/book';
import { DECKS, DECK_IDS } from '../../game/modes/poker/decks';
import { scoreHand } from '../../game/modes/poker/score';
import type { DeckId, HandCtx } from '../../game/modes/poker/types';
// Only the bar; the Safari itself stays out of this chunk.
import { SafariMeterComponent } from '../safari/meter';
import { BOOK_OPEN, FROM_GAME } from './book-place';
import { PokerDailyComponent } from './daily';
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

/** What a start can be about: a free run with this deck, or the scored one of today. */
export type Trip = DeckId | 'daily';

/**
 * Inputs: `dealing` = the run that is being started; `offline` = the one whose cards could not be
 * had; `blocked` = the run could not be saved. Outputs: `go`, `resume` (also to the result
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
    RouterLink,
    SafariMeterComponent,
    PokerCardComponent,
    PokerDailyComponent,
    PokerSignComponent,
  ],
  templateUrl: './start.html',
  styleUrl: './start.scss',
})
export class PokerStartComponent {
  protected readonly poker = inject(PokerService);
  protected readonly words = inject(PokerWords);
  private readonly traits = inject(PokerAssets).traits;

  readonly dealing = input<Trip | null>(null);
  readonly offline = input<Trip | null>(null);
  readonly blocked = input(false);
  readonly go = output<Trip>();
  readonly shut = output<DeckId>();
  readonly resume = output<void>();
  readonly reload = output<void>();

  /** The open run, unless it is the one of today: that has its own card. */
  protected readonly open = computed(() => (this.poker.daily().run ? null : this.poker.open()));
  protected readonly over = computed(() => (this.poker.daily().run ? null : this.poker.over()));

  protected readonly toBook = BOOK_OPEN;
  protected readonly fromHere = FROM_GAME;
  protected readonly book = computed(() => countBook(this.poker.book()));

  protected readonly decks = computed(() => {
    const { rounds, stake } = this.poker.meta();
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
        stakes: stake[id],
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
