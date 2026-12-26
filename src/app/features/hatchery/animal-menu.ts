/** All that can be done with one animal. Whatever is not possible now says why. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { DITTO } from '../../game/modes/hatchery/compat';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { canSell } from '../../game/modes/hatchery/now';
import { PRICE, SELL_PRICE } from '../../game/modes/hatchery/prices';
import { isBusy } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryAction, HatcheryState, Stat } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords, STAT_NAMES } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import type { Place } from './nest';

/**
 * Inputs: `state`, `animal`, `answer` = what the last press in here brought. Outputs: `act`, `train` = choose a move for it, `refused` = why a press
 * does nothing, `closed`.
 */
@Component({
  selector: 'pv-hatchery-animal-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent, HatcheryAnimalComponent],
  templateUrl: './animal-menu.html',
  styleUrl: './sheet.scss',
})
export class HatcheryAnimalMenuComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(HatcheryWords);
  protected readonly PRICE = PRICE;
  protected readonly SELL_PRICE = SELL_PRICE;

  readonly state = input.required<HatcheryState>();
  readonly animal = input.required<Animal>();
  readonly answer = input('');
  readonly act = output<HatcheryAction>();
  readonly train = output<void>();
  readonly refused = output<string>();
  readonly closed = output<void>();

  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  /** On the closing day the menu only shows the animal. */
  protected readonly isOpen = computed(() => this.state().phase === 'week');

  protected readonly places = computed(() => {
    const { owned, places } = this.state();
    const all: readonly Place[] = owned.third ? [0, 1, 2] : [0, 1];
    return all.map((at) => ({ at, isHere: places[at] === this.animal().id }));
  });

  protected readonly moves = computed(() =>
    this.animal().moves.map(({ id }) => ({
      id,
      name: this.words.move(id),
      wanted: this.wanted().has(id),
    })),
  );

  protected readonly canLearn = computed(() => {
    const { dex, moves } = this.animal();
    const level = this.hatchery.data()!.lines.get(dex)?.level ?? [];
    return [...level].some((id) => !moves.some((known) => known.id === id));
  });

  protected readonly stats = computed(() => {
    const { items, bracerStat } = this.state();
    const isHeld = items.bracer === this.animal().id;
    return STAT_NAMES.map((_, i) => ({
      stat: i as Stat,
      name: this.words.stat(i as Stat),
      isOn: isHeld && bracerStat === i,
    }));
  });

  protected readonly againstJudge = computed(() =>
    this.state().money < PRICE.judge
      ? this.i18n.t('The judge costs {0} Taler.', [PRICE.judge])
      : '',
  );
  protected readonly againstSale = computed(() => {
    const state = this.state();
    const { id } = this.animal();
    if (canSell(state, id, this.hatchery.data()!)) return '';
    return isBusy(state, id)
      ? this.i18n.t('It has something to do this week, so it stays.')
      : this.i18n.t('It stays: without it, no two Pokémon here would fit.');
  });
  protected readonly againstLesson = computed(() =>
    this.canLearn()
      ? ''
      : this.animal().dex === DITTO
        ? this.i18n.t('Ditto learns no special moves.')
        : this.i18n.t('It knows every special move it can learn.'),
  );

  /** A press that is not possible now is answered, not ignored. */
  protected press(reason: string, action: HatcheryAction | null): void {
    if (reason) this.refused.emit(reason);
    else if (action) this.act.emit(action);
    else this.train.emit();
  }
}
