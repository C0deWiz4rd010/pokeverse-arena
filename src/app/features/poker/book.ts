/** The combo book: all 55 words that can make a combo, each with the biggest one so far. */
import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { isRecord } from '../../core/storage/guards';
import { IconComponent } from '../../core/ui/icon/icon';
import { countBook, pagesOf } from '../../game/modes/poker/book';
import { MAX_SIZE } from '../../game/modes/poker/combo';
// Only the bar; the Safari itself stays out of this chunk.
import { SafariMeterComponent } from '../safari/meter';
import { BOOK_SHUT, isFromGame } from './book-place';
import { PokerWords } from './poker-words';
import { PokerService } from './poker.service';
import { PokerSignComponent, tintOf } from './sign';

@Component({
  selector: 'pv-poker-book',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerSignComponent, SafariMeterComponent],
  templateUrl: './book.html',
  styleUrl: './book.scss',
})
export class PokerBookComponent {
  private readonly poker = inject(PokerService);
  protected readonly words = inject(PokerWords);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  protected readonly most = MAX_SIZE;
  /** The cards of a combo, drawn beside its number. */
  protected readonly places = Array.from({ length: MAX_SIZE }, (_, i) => i + 1);
  protected readonly count = computed(() => countBook(this.poker.book()));
  protected readonly pages = computed(() =>
    pagesOf(this.poker.book()).map(({ feature, words }) => ({
      feature,
      found: words.filter(({ size }) => size).length,
      words: words.map((entry) => ({ ...entry, tint: tintOf(feature, entry.word) })),
    })),
  );

  /** A step back in the history, unless the book was opened in another way: then it is replaced. */
  protected back(): void {
    const state = this.location.getState();
    if (isFromGame(state)) return this.location.back();
    // Closing it, the page moves the focus and what has it into sight; the top would come after it.
    void this.router.navigate([], {
      queryParams: BOOK_SHUT,
      queryParamsHandling: 'merge',
      scroll: 'manual',
      replaceUrl: true,
      // What lies before it stays the same.
      state: isRecord(state) ? state : undefined,
    });
  }
}
