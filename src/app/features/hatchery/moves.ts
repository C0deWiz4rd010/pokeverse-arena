/** The special moves of an animal in one line: those that an open order wants come first, with a star. */
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { HatcheryWords } from './hatchery-words';

/**
 * Inputs: `moves` as ids, `wanted` = moves of the open orders, `most` = how many are written out.
 * On a phone below 360 px it is one fewer; the others are a number then. Ears always get all of them,
 * and with `full` the eyes do too, in as many lines as it takes.
 */
@Component({
  selector: 'pv-hatchery-moves',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  host: { '[class.full]': 'full()' },
  template: `
    <span class="all" aria-hidden="true">
      @for (move of shown(); track move.id) {
        <span class="move" [class.wanted]="move.wanted" [class.second]="!full() && $index && $last">
          @if (move.wanted) {
            <pv-icon name="star" />
          }
          {{ move.name }}</span
        >
      } @empty {
        <span>{{ 'No special move' | t }}</span>
      }
      @if (rest(); as more) {
        <b class="wide">+{{ more }}</b>
      }
      @if (!full() && shown().length > 1) {
        <b class="narrow">+{{ rest() + 1 }}</b>
      }
    </span>
    <span class="sr-only">{{ spoken() }}</span>
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .all {
      display: flex;
      gap: 0.1rem 0.5rem;
      min-width: 0;
      white-space: nowrap;
    }
    .move {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .move.wanted {
      color: var(--accent-3);
      font-weight: 700;
    }
    pv-icon {
      vertical-align: -0.12em;
    }
    b {
      flex: none;
    }
    .narrow {
      display: none;
    }
    :host(.full) .all {
      flex-wrap: wrap;
      white-space: normal;
    }
    :host(.full) .move:not(:last-child)::after {
      content: ' ·';
    }
    @container (max-width: 16rem) {
      .all {
        flex-wrap: wrap;
        overflow-wrap: anywhere;
        white-space: normal;
      }
    }
    @media (max-width: 360px) {
      .second,
      .wide {
        display: none;
      }
      .narrow {
        display: inline;
      }
    }
  `,
})
export class HatcheryMovesComponent {
  private readonly words = inject(HatcheryWords);

  readonly moves = input.required<readonly number[]>();
  readonly wanted = input.required<ReadonlySet<number>>();
  readonly most = input(2);
  readonly full = input(false);

  private readonly all = computed(() => {
    const wanted = this.wanted();
    return this.moves()
      .map((id) => ({ id, name: this.words.move(id), wanted: wanted.has(id) }))
      .sort((a, b) => Number(b.wanted) - Number(a.wanted));
  });
  protected readonly shown = computed(() =>
    this.full() ? this.all() : this.all().slice(0, this.most()),
  );
  protected readonly rest = computed(() => this.all().length - this.shown().length);
  protected readonly spoken = computed(() =>
    this.all()
      .map(({ name, wanted }) => (wanted ? this.words.wanted(name) : name))
      .join(', '),
  );
}
