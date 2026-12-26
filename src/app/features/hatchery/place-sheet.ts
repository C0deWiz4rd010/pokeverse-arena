/**
 * Who shall sit at a place of the nest. Those that fit come first, with the child they would have,
 * so that the choice needs no other page; the others can be shown with the reason why not.
 */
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
import { fits } from '../../game/modes/hatchery/compat';
import { eggPreview, wantedMoves } from '../../game/modes/hatchery/inherit';
import { animalOf } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryState } from '../../game/modes/hatchery/types';
// The frame is the same in both games.
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { orderFor, uncovered } from './needs';
import type { Place } from './nest';
import { injectRefocus } from './refocus';

interface Row {
  readonly animal: Animal;
  readonly fits: boolean;
  /** The child, the reason why not, or for the first of a pair how many partners it has. */
  readonly text: string;
  readonly isOrdered: boolean;
  /** What else happens when it comes here. */
  readonly also: string;
  readonly rank: number;
}

/**
 * Inputs: `state`, `at` = the place. Outputs: `chosen` = an id or null for nobody, `turned` = more
 * animals are shown, `closed`.
 */
@Component({
  selector: 'pv-hatchery-place-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent, HatcheryAnimalComponent],
  template: `
    <pv-poker-dialog [title]="title()" (closed)="closed.emit()">
      @if (own()) {
        <button type="button" class="btn leave" (click)="chosen.emit(null)">
          {{ 'Leave empty' | t }}
        </button>
      }
      <ul>
        @for (row of shown(); track row.animal.id) {
          <li>
            <button
              type="button"
              class="row"
              [class.off]="!row.fits"
              [attr.data-animal]="row.animal.id"
              [attr.data-autofocus]="$first ? '' : null"
              (click)="chosen.emit(row.animal.id)"
            >
              <pv-hatchery-animal [animal]="row.animal" [wanted]="wanted()" />
              <span class="what">
                <pv-icon [name]="row.fits ? 'heart' : 'heart-crack'" />
                <span>
                  {{ row.text }}
                  @if (row.isOrdered) {
                    <b><pv-icon name="star" /> {{ 'That is ordered!' | t }}</b>
                  }
                  @if (row.also) {
                    <em>{{ row.also }}</em>
                  }
                </span>
              </span>
            </button>
          </li>
        } @empty {
          <li class="none">
            {{ 'Nobody here fits {0}.' | t: [partner() ? words.who(partner()!) : ''] }}
          </li>
        }
      </ul>
      @if (rest(); as more) {
        <button
          type="button"
          class="btn all"
          [attr.data-autofocus]="shown().length ? null : ''"
          (click)="showAll()"
        >
          {{ 'Show all, also who does not fit ({0})' | t: [more] }}
        </button>
      }
    </pv-poker-dialog>
  `,
  styleUrl: './sheet.scss',
})
export class HatcheryPlaceSheetComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly at = input.required<Place>();
  readonly chosen = output<number | null>();
  /** Other buttons lie under the finger now: the second half of a double tap must not press one. */
  readonly turned = output<void>();
  readonly closed = output<void>();

  private readonly refocus = injectRefocus();
  protected readonly all = signal(false);
  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  protected readonly own = computed(() => animalOf(this.state(), this.state().places[this.at()]));

  /** Whoever sits beside this place. In the middle there can be two of them. */
  private readonly beside = computed(() => {
    const state = this.state();
    const ats = this.at() === 1 ? [0, 2] : [1];
    return ats.map((at) => animalOf(state, state.places[at]!)).filter((one) => one !== null);
  });
  protected readonly partner = computed(() => this.beside()[0] ?? null);

  protected readonly title = computed(() => {
    const partner = this.partner();
    return partner
      ? this.i18n.t('Who fits {0}?', [this.words.who(partner)])
      : this.i18n.t('Place {0}: who comes first?', [this.at() + 1]);
  });

  private readonly rows = computed<readonly Row[]>(() => {
    const state = this.state();
    const own = this.own();
    return state.stable
      .filter((animal) => animal !== own && !this.beside().includes(animal))
      .map((animal) => this.row(animal, state))
      .sort((a, b) => Number(b.fits) - Number(a.fits) || b.rank - a.rank);
  });
  protected readonly shown = computed(() =>
    this.all() ? this.rows() : this.rows().filter((row) => row.fits),
  );
  protected readonly rest = computed(() => this.rows().length - this.shown().length);

  protected showAll(): void {
    const next = this.shown().length + 1;
    this.all.set(true);
    this.turned.emit();
    this.refocus(`li:nth-child(${next}) .row`);
  }

  private row(animal: Animal, state: HatcheryState): Row {
    const data = this.hatchery.data()!;
    const [moveId] = state.train?.[0] === animal.id ? [state.train[1]] : [];
    const also =
      moveId === undefined
        ? ''
        : this.i18n.t('Stops learning {0} for it.', [this.words.move(moveId)]);
    const wanted = this.wanted();
    const known = animal.moves.filter(({ id }) => wanted.has(id)).length;
    const beside = this.beside();
    if (!beside.length) {
      const count = state.stable.filter(
        (one) => one !== animal && fits(animal, one, data).ok,
      ).length;
      return {
        animal,
        fits: count > 0,
        text: count
          ? this.i18n.t('Fits {0} Pokémon here', [count])
          : this.i18n.t('Fits nobody here'),
        isOrdered: false,
        also,
        rank: known,
      };
    }
    const partner = beside.find((one) => fits(animal, one, data).ok);
    if (!partner) {
      const text = this.words.pair(beside[0]!, animal, data);
      return { animal, fits: false, text, isOrdered: false, also, rank: 0 };
    }
    const egg = eggPreview(animal, partner, state, data)!;
    const isOrdered = !!orderFor(uncovered(state), egg);
    const passed = egg.moves.filter((id) => wanted.has(id));
    const words = [
      this.words.species(egg.dex),
      ...(passed.length ? passed : egg.moves.slice(0, 2)).map((id) => this.words.move(id)),
    ];
    return {
      animal,
      fits: true,
      text: this.i18n.t('Child: {0}', [words.join(' · ')]),
      isOrdered,
      also,
      rank: Number(isOrdered) * 8 + passed.length,
    };
  }
}
