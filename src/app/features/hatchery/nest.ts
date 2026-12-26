/** The nest: who sits in it, whether they fit and why, and what is known about their next egg. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { HatcheryState, Item } from '../../game/modes/hatchery/types';
import { HatcheryEggComponent } from './egg';
import { HatcheryWords, ITEM_NAMES, SEX_SIGNS } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { SHORT, injectMedia } from './media';
import { orderFor, uncovered } from './needs';
import { couplesOf } from './outlook';

export type Place = 0 | 1 | 2;

/**
 * Input: `state`. Outputs: `choose` = the place whose animal is to be chosen, `hold` = the animal
 * whose item button was pressed.
 */
@Component({
  selector: 'pv-hatchery-nest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, HatcheryEggComponent],
  templateUrl: './nest.html',
  styleUrl: './nest.scss',
})
export class HatcheryNestComponent {
  private readonly hatchery = inject(HatcheryService);
  protected readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly choose = output<Place>();
  readonly hold = output<number>();

  /** Rows instead of cards: with a third place, or where there is no height. */
  private readonly short = injectMedia(SHORT);
  protected readonly rows = computed(() => this.short() || this.state().owned.third);

  protected readonly places = computed(() => {
    const state = this.state();
    const all: readonly Place[] = state.owned.third ? [0, 1, 2] : [0, 1];
    return all.map((at) => {
      const animal = animalOf(state, state.places[at]);
      const item = animal && itemOf(state, animal.id);
      const name = animal && this.words.species(animal.dex);
      const sign = animal ? SEX_SIGNS[animal.sex] : '';
      return {
        at,
        // The id too, so that another animal is another element: its picture never shows the old one.
        key: `${at}:${animal?.id ?? '-'}`,
        animal,
        sprite: animal && spriteUrl(animal.dex, animal.shiny),
        name,
        sign: name?.endsWith(sign) ? '' : sign,
        item: item && ITEM_NAMES[item],
        pairs:
          at === 0
            ? 'pair-0'
            : at === 2
              ? 'pair-1'
              : state.owned.third
                ? 'pair-0 pair-1'
                : 'pair-0',
      };
    });
  });

  protected readonly pairs = computed(() => {
    const state = this.state();
    const data = this.hatchery.data()!;
    const wanted = wantedMoves(state.orders);
    // Two pairs have to stand on one screen, with one line and a half for each.
    const most = state.owned.third ? 1 : 2;
    return couplesOf(state, data).map((couple, at) => {
      const { a, b, egg, but } = couple;
      const order = egg && !but && orderFor(uncovered(state), egg);
      // The last thing it says is when it hatches; moves that nobody wants come last and may be cut.
      const moves =
        egg && [...egg.moves].sort((x, y) => Number(wanted.has(y)) - Number(wanted.has(x)));
      return {
        at,
        state: egg ? 'yes' : a && b ? 'no' : 'open',
        /** They fit, and still nothing comes of it: that is more important than the egg. */
        but,
        text: this.words.couple(couple, data),
        egg: egg && {
          dex: egg.dex,
          near: egg.weeks === 1,
          name: this.words.species(egg.dex),
          words: this.words.egg({ ...egg, moves: moves!.slice(0, most) }),
          rest: Math.max(0, egg.moves.length - most),
          order: order && this.words.species(order.dex),
        },
      };
    });
  });
}

/** The item that an animal holds. */
export const itemOf = ({ items }: HatcheryState, id: number): Item | null =>
  items.everstone === id ? 'everstone' : items.bracer === id ? 'bracer' : null;
