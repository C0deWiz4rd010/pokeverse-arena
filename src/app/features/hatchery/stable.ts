/** The stable: everybody who lives here, with filters that answer "who fits?" and "who helps?". */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { ROOM } from '../../game/modes/hatchery/check';
import { fits } from '../../game/modes/hatchery/compat';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { animalOf, crowdOf } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords, ITEM_NAMES } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { helps, readyFor } from './needs';
import { itemOf } from './nest';

/** Input: `state`. Output: `open` = the id of the animal whose menu is asked for. */
@Component({
  selector: 'pv-hatchery-stable',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, HatcheryAnimalComponent],
  template: `
    <h3 id="hatchery-stable" tabindex="-1">
      {{ 'Stable: {0} of {1} places taken' | t: [crowd(), ROOM] }}
    </h3>
    @if (chips().length) {
      <div class="chips" role="group" [attr.aria-label]="'Show only' | t">
        @for (chip of chips(); track chip.key) {
          <button
            type="button"
            class="btn"
            [attr.data-chip]="chip.key"
            [attr.aria-pressed]="chip.key === active()?.key"
            (click)="chosen.set(chip.key === active()?.key ? null : chip.key)"
          >
            @if (chip.key === active()?.key) {
              <pv-icon name="check" />
            }
            {{ chip.text }}
          </button>
        }
      </div>
    }
    <ul>
      @for (row of rows(); track row.animal.id) {
        <li>
          <button
            type="button"
            class="row"
            aria-haspopup="dialog"
            [attr.data-animal]="row.animal.id"
            (click)="open.emit(row.animal.id)"
          >
            <pv-hatchery-animal [animal]="row.animal" [wanted]="wanted()" />
            @if (row.notes.length) {
              <span class="notes">
                @for (note of row.notes; track note) {
                  <span>{{ note }}</span>
                }
              </span>
            }
          </button>
        </li>
      } @empty {
        <li class="none">{{ 'Nobody here.' | t }}</li>
      }
    </ul>
  `,
  styleUrl: './stable.scss',
})
export class HatcheryStableComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);
  protected readonly ROOM = ROOM;

  readonly state = input.required<HatcheryState>();
  readonly open = output<number>();

  protected readonly chosen = signal<string | null>(null);
  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  protected readonly crowd = computed(() => crowdOf(this.state()));

  protected readonly chips = computed(() => {
    const state = this.state();
    const data = this.hatchery.data()!;
    const places = state.places.flatMap((id, at) => {
      const animal = animalOf(state, id);
      return animal
        ? [
            {
              key: `place-${at + 1}`,
              text: this.i18n.t('Fits place {0}', [at + 1]),
              test: (one: Animal) => one !== animal && fits(one, animal, data).ok,
            },
          ]
        : [];
    });
    const orders = state.orders.map((order) => ({
      key: `order-${order.no}`,
      text: this.i18n.t('For {0}', [this.words.species(order.dex)]),
      test: (one: Animal) => helps(one, order, data),
    }));
    return [...places, ...orders];
  });
  /** A chip whose place or order is gone no longer hides anybody. */
  protected readonly active = computed(
    () => this.chips().find(({ key }) => key === this.chosen()) ?? null,
  );

  protected readonly rows = computed(() => {
    const state = this.state();
    const test = this.active()?.test;
    return state.stable
      .filter((animal) => !test || test(animal))
      .map((animal) => ({ animal, notes: this.notes(animal, state) }));
  });

  /** What it is doing, and what it could do right now. */
  private notes(animal: Animal, state: HatcheryState): string[] {
    const at = state.places.indexOf(animal.id);
    const item = itemOf(state, animal.id);
    const ready = state.orders.find((order) => readyFor({ stable: [animal] }, order).length);
    return [
      ...(ready ? [this.i18n.t('Ready for an order!')] : []),
      ...(at >= 0 ? [this.i18n.t('In the nest, place {0}', [at + 1])] : []),
      ...(state.train?.[0] === animal.id
        ? [this.i18n.t('Learning {0}', [this.words.move(state.train[1])])]
        : []),
      ...(item ? [this.i18n.t('Holds: {0}', [this.i18n.t(ITEM_NAMES[item])])] : []),
    ];
  }
}
