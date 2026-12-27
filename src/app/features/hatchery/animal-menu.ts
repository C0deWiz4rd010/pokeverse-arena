/** What a tap on an animal is mostly for: into the nest, into training, or a closer look. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { DITTO } from '../../game/modes/hatchery/compat';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import type { Animal, HatcheryAction, HatcheryState } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import type { Place } from './nest';

/**
 * Inputs: `state`, `animal`, `answer` = what the last press in here brought. Outputs: `act`,
 * `train` = choose a move for it, `details` = its sheet, `refused` = why a press does nothing,
 * `closed`.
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

  readonly state = input.required<HatcheryState>();
  readonly animal = input.required<Animal>();
  readonly answer = input('');
  readonly act = output<HatcheryAction>();
  readonly train = output<void>();
  readonly details = output<void>();
  readonly refused = output<string>();
  readonly closed = output<void>();

  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  protected readonly places = computed(() => {
    const { owned, places } = this.state();
    const all: readonly Place[] = owned.third ? [0, 1, 2] : [0, 1];
    return all.map((at) => ({ at, isHere: places[at] === this.animal().id }));
  });

  protected readonly canLearn = computed(() => {
    const { dex, moves } = this.animal();
    const level = this.hatchery.data()!.lines.get(dex)?.level ?? [];
    return [...level].some((id) => !moves.some((known) => known.id === id));
  });

  protected readonly againstLesson = computed(() =>
    this.canLearn()
      ? ''
      : this.animal().dex === DITTO
        ? this.i18n.t('Ditto learns no special moves.')
        : this.i18n.t('It knows every special move it can learn.'),
  );

  /** A press that is not possible now is answered, not ignored. */
  protected learn(): void {
    const reason = this.againstLesson();
    if (reason) this.refused.emit(reason);
    else this.train.emit();
  }
}
