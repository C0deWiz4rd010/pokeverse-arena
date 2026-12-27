/** An animal in a list: picture, name with its sex, special moves, nature and egg groups. */
import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  inject,
  input,
} from '@angular/core';
import { IconComponent } from '../../core/ui/icon/icon';
import { spriteUrl } from '../../core/utils/dex';
import type { Animal } from '../../game/modes/hatchery/types';
import { HatcheryWords, SEX_SIGNS } from './hatchery-words';
import { HatcheryMovesComponent } from './moves';

/**
 * Inputs: `animal`, `wanted` = moves of the open orders, `liked` = its nature is what is asked for,
 * `full` = all moves and what is known of its values, where nothing else tells them.
 */
@Component({
  selector: 'pv-hatchery-animal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, HatcheryMovesComponent],
  template: `
    <img [src]="sprite()" alt="" width="48" height="48" draggable="false" />
    <span class="facts">
      <strong
        ><span class="name">{{ words.species(animal().dex) }}</span
        >&ngsp;
        @if (sign(); as sex) {
          <span class="sex" [class]="animal().sex" aria-hidden="true">{{ sex }}</span>
        }
        <span class="sr-only">, {{ words.sex(animal().sex) }}, </span>
        @if (animal().shiny) {
          <pv-icon name="sparkles" />
        }
      </strong>
      <pv-hatchery-moves [moves]="moves()" [wanted]="wanted()" [full]="full()" />
      <span class="more"
        ><span class="nature" [class.liked]="liked()">
          @if (liked()) {
            <pv-icon name="star" />
          }
          {{ words.nature(animal().nature) }}</span
        ><span aria-hidden="true"> · </span
        ><span class="groups">{{ words.groups(animal().dex) }}</span></span
      >
      @if (full()) {
        <span class="known">{{
          animal().judged ? words.values(animal()) : words.hint(animal())
        }}</span>
      }
    </span>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 48px minmax(0, 1fr);
      align-items: center;
      gap: var(--space-2);
      min-width: 0;
      text-align: left;
    }
    img {
      width: 48px;
      height: 48px;
      image-rendering: pixelated;
    }
    .facts {
      display: grid;
      min-width: 0;
      font-size: var(--fs-xs);
      line-height: 1.3;
    }
    strong {
      display: flex;
      align-items: baseline;
      gap: 0.3em;
      min-width: 0;
      font-size: var(--fs-md);
      line-height: 1.2;
    }
    .name,
    .more {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sex {
      font-weight: 800;
    }
    .f {
      color: #ff9fd0;
    }
    .m {
      color: #8fc1ff;
    }
    .more {
      color: var(--text-dim);
    }
    .liked {
      color: var(--accent-3);
      font-weight: 700;
    }
    pv-icon {
      color: var(--accent-3);
      font-size: 0.9em;
      vertical-align: -0.12em;
    }
    /* Letters twice as big: the picture on top, and the name in full. */
    @container (max-width: 16rem) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
      .name,
      .more {
        overflow-wrap: anywhere;
        white-space: normal;
      }
    }
  `,
})
export class HatcheryAnimalComponent {
  protected readonly words = inject(HatcheryWords);

  readonly animal = input.required<Animal>();
  readonly wanted = input.required<ReadonlySet<number>>();
  readonly liked = input(false);
  readonly full = input(false, { transform: booleanAttribute });

  protected readonly sign = computed(() => {
    const { dex, sex } = this.animal();
    // Nidoran has it in its name.
    return this.words.species(dex).endsWith(SEX_SIGNS[sex]) ? '' : SEX_SIGNS[sex];
  });
  protected readonly sprite = computed(() => spriteUrl(this.animal().dex, this.animal().shiny));
  protected readonly moves = computed(() => this.animal().moves.map(({ id }) => id));
}
