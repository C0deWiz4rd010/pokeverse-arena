/** All about one animal: what it is, whom it comes from, and what it can pass on. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { DITTO } from '../../game/modes/hatchery/compat';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { canSell } from '../../game/modes/hatchery/now';
import { PRICE, SELL_PRICE } from '../../game/modes/hatchery/prices';
import { isBusy } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryAction, HatcheryState, Stat } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryWords, STAT_NAMES } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

/**
 * Inputs: `state`, `animal`, `answer` = what the last press in here brought. Outputs: `act`,
 * `refused` = why a press does nothing, `closed`.
 */
@Component({
  selector: 'pv-hatchery-animal-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent],
  templateUrl: './animal-sheet.html',
  styleUrls: ['./sheet.scss', './animal-sheet.scss'],
})
export class HatcheryAnimalSheetComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(HatcheryWords);
  protected readonly PRICE = PRICE;
  protected readonly SELL_PRICE = SELL_PRICE;

  readonly state = input.required<HatcheryState>();
  readonly animal = input.required<Animal>();
  readonly answer = input('');
  readonly act = output<HatcheryAction>();
  readonly refused = output<string>();
  readonly closed = output<void>();

  protected readonly sprite = computed(() => spriteUrl(this.animal().dex, this.animal().shiny));
  protected readonly holdsStone = computed(() => this.state().items.everstone === this.animal().id);

  protected readonly moves = computed(() => {
    const wanted = wantedMoves(this.state().orders);
    return this.animal().moves.map(({ id, links }) => ({
      id,
      links,
      name: this.words.move(id),
      wanted: wanted.has(id),
    }));
  });

  /** Only the species are known of them. With a Ditto nobody is mother or father by the rules. */
  protected readonly parents = computed(() => {
    const { from } = this.animal();
    if (!from) return null;
    const roles = from.includes(DITTO) ? ['Parent', 'Parent'] : ['Mother', 'Father'];
    return from.map((dex, i) => ({
      role: roles[i]!,
      name: this.words.species(dex),
      sprite: spriteUrl(dex),
    }));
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

  /** A press that is not possible now is answered, not ignored. */
  protected press(reason: string, action: HatcheryAction): void {
    if (reason) this.refused.emit(reason);
    else this.act.emit(action);
  }
}
