/** Who learns which move this week: first the animal, then the move. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { animalOf, isInNest } from '../../game/modes/hatchery/stable';
import type { Animal, HatcheryState } from '../../game/modes/hatchery/types';
import { PokerDialogComponent } from '../poker/dialog';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { injectRefocus } from './refocus';

/**
 * Inputs: `state`, `who` = the animal when it is chosen already. Outputs: `chosen` = the animal and
 * its move, `turned` = another list is shown, `closed`.
 */
@Component({
  selector: 'pv-hatchery-train-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, PokerDialogComponent, HatcheryAnimalComponent],
  template: `
    <pv-poker-dialog [title]="title()" (closed)="closed.emit()">
      @if (pupil(); as animal) {
        @if (isInNest(state(), animal.id)) {
          <p id="lesson-nest">{{ '{0} leaves the nest for it.' | t: [words.who(animal)] }}</p>
        }
        @if (forgets(); as loss) {
          <p id="lesson-loss" class="loss"><pv-icon name="triangle-alert" /> {{ loss }}</p>
        }
        <ul>
          @for (move of moves(); track move.id) {
            <li>
              <button
                type="button"
                class="row move"
                [attr.data-move]="move.id"
                [attr.data-autofocus]="$first ? '' : null"
                [attr.aria-describedby]="about()"
                (click)="chosen.emit({ id: animal.id, move: move.id })"
              >
                <strong>{{ move.name }}</strong>
                @if (move.wanted) {
                  <span><pv-icon name="star" /> {{ 'wanted' | t }}</span>
                }
              </button>
            </li>
          }
        </ul>
        @if (rest(); as more) {
          <button
            type="button"
            class="btn all"
            [attr.data-autofocus]="moves().length ? null : ''"
            (click)="showAll()"
          >
            {{ 'Show {0} more' | t: [more] }}
          </button>
        }
      } @else {
        <p>
          {{
            'A Pokémon can pass its special moves on to its children. Learning takes this week.' | t
          }}
        </p>
        <ul>
          @for (one of pupils(); track one.animal.id) {
            <li>
              <button
                type="button"
                class="row"
                [attr.data-animal]="one.animal.id"
                [attr.data-autofocus]="$first ? '' : null"
                (click)="choose(one.animal)"
              >
                <pv-hatchery-animal [animal]="one.animal" [wanted]="wanted()" />
                <span class="what">
                  <pv-icon [name]="one.wanted ? 'star' : 'target'" />
                  <span>{{ one.text }}</span>
                </span>
              </button>
            </li>
          } @empty {
            <li class="none">{{ 'Nobody here can learn a special move.' | t }}</li>
          }
        </ul>
      }
    </pv-poker-dialog>
  `,
  styleUrl: './sheet.scss',
})
export class HatcheryTrainSheetComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(HatcheryWords);
  protected readonly isInNest = isInNest;

  readonly state = input.required<HatcheryState>();
  readonly who = input<number | null>(null);
  readonly chosen = output<{ readonly id: number; readonly move: number }>();
  /** Other buttons lie under the finger now: the second half of a double tap must not press one. */
  readonly turned = output<void>();
  readonly closed = output<void>();

  private readonly refocus = injectRefocus();
  protected readonly pupil = linkedSignal(() => animalOf(this.state(), this.who()));
  protected readonly all = signal(false);
  protected readonly wanted = computed(() => wantedMoves(this.state().orders));

  protected readonly title = computed(() => {
    const pupil = this.pupil();
    return pupil
      ? this.i18n.t('What shall {0} learn?', [this.words.who(pupil)])
      : this.i18n.t('Who learns a move?');
  });

  /** Which move goes when it knows four; that is the same one for every new move. */
  protected readonly forgets = computed(() => {
    const [pupil, first] = [this.pupil(), this.lessons()[0]];
    return pupil && first ? this.words.forgets(pupil, first.id, this.state()) : '';
  });

  /** The sentences above the moves, for the ears: the focus starts below them. */
  protected readonly about = computed(() => {
    const pupil = this.pupil();
    const ids = [
      ...(pupil && isInNest(this.state(), pupil.id) ? ['lesson-nest'] : []),
      ...(this.forgets() ? ['lesson-loss'] : []),
    ];
    return ids.join(' ') || null;
  });

  private readonly lessons = computed(() => {
    const pupil = this.pupil();
    if (!pupil) return [];
    const wanted = this.wanted();
    return this.lessonsOf(pupil)
      .map((id) => ({ id, name: this.words.move(id), wanted: wanted.has(id) }))
      .sort((a, b) => Number(b.wanted) - Number(a.wanted) || a.name.localeCompare(b.name));
  });
  /** What nobody has ordered is folded away; without anything ordered there is nothing to fold. */
  protected readonly moves = computed(() => {
    const all = this.lessons();
    const wanted = all.filter((move) => move.wanted);
    return this.all() || !wanted.length ? all : wanted;
  });
  protected readonly rest = computed(() => this.lessons().length - this.moves().length);

  /** Who can learn an ordered move comes first. */
  protected readonly pupils = computed(() => {
    const wanted = this.wanted();
    return this.state()
      .stable.map((animal) => {
        const moves = this.lessonsOf(animal);
        const ordered = moves.filter((id) => wanted.has(id));
        return {
          animal,
          count: moves.length,
          wanted: ordered.length,
          text: ordered.length
            ? this.i18n.t('Can learn {0}, and that is wanted.', [
                this.words.list(ordered.map((id) => this.words.move(id))),
              ])
            : this.i18n.plural(moves.length, 'Can learn {0} move', 'Can learn {0} moves'),
        };
      })
      .filter(({ count }) => count > 0)
      .sort((a, b) => b.wanted - a.wanted);
  });

  protected choose(animal: Animal): void {
    this.pupil.set(animal);
    this.turned.emit();
    this.refocus('.move, button.all');
  }

  protected showAll(): void {
    const next = this.moves().length + 1;
    this.all.set(true);
    this.turned.emit();
    this.refocus(`li:nth-child(${next}) .move`);
  }

  private lessonsOf({ dex, moves }: Animal): number[] {
    const level = this.hatchery.data()!.lines.get(dex)?.level ?? [];
    return [...level].filter((id) => !moves.some((known) => known.id === id));
  }
}
