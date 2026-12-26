/** Below the nest: who learns a move this week, and the eggs with the weeks they still need. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryEggComponent } from './egg';
import { HatcheryWords } from './hatchery-words';
import { orderFor } from './needs';

/** The longest any egg takes. */
const MOST_WEEKS = 4;

/** Input: `state`. Outputs: `train` = choose who learns, `rest` = nobody learns this week. */
@Component({
  selector: 'pv-hatchery-brood',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, HatcheryEggComponent],
  templateUrl: './brood.html',
  styleUrl: './brood.scss',
})
export class HatcheryBroodComponent {
  protected readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly train = output<void>();
  readonly rest = output<void>();

  protected readonly lesson = computed(() => {
    const state = this.state();
    const animal = animalOf(state, state.train?.[0] ?? null);
    return (
      animal && {
        sprite: spriteUrl(animal.dex, animal.shiny),
        text: this.words.lesson(animal, state.train![1], state),
      }
    );
  });

  /** The next one to hatch first. */
  protected readonly eggs = computed(() => {
    const state = this.state();
    return [...state.eggs]
      .sort((a, b) => a.left - b.left || a.id - b.id)
      .map((egg) => {
        const moves = egg.moves.map(({ id }) => id);
        const nature = egg.sure ? egg.nature : null;
        const order = orderFor(state, { dex: egg.dex, moves, nature, weeks: egg.left });
        return {
          id: egg.id,
          dex: egg.dex,
          left: egg.left,
          name: this.words.species(egg.dex),
          when: this.words.left(egg.left, state),
          moves: moves.map((id) => this.words.move(id)).join(' · '),
          isOrdered: !!order,
          // One dot for each week it still needs.
          dots: Array.from({ length: Math.min(MOST_WEEKS, egg.left) }, (_, i) => i),
        };
      });
  });
}
