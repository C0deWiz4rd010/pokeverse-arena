/** The closing day of a free run: who of those that hatched here comes along to the next one. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { childrenOf } from '../../game/modes/hatchery/meta';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';

/** Empty when nobody can be chosen. Input: `state`. Output: `choose`, null = nobody new. */
@Component({
  selector: 'pv-hatchery-heir',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, RadioGroupDirective, HatcheryAnimalComponent],
  template: `
    @if (children().length) {
      <!-- No section: for the gamepad it belongs to the orders above it and to the button below. -->
      <div class="heirs" role="group" aria-labelledby="hatchery-heir">
        <h3 id="hatchery-heir" tabindex="-1">{{ 'Who becomes your heir?' | t }}</h3>
        <p id="hatchery-heir-what">
          {{
            'Your heir is one Pokémon more in your next free run. It keeps its moves, its nature and four fifths of its values.'
              | t
          }}
        </p>
        <div
          pvRadioGroup
          data-pad-looks
          aria-labelledby="hatchery-heir"
          aria-describedby="hatchery-heir-what"
        >
          <button
            type="button"
            role="radio"
            data-heir="0"
            [attr.aria-checked]="state().heir === null"
            [attr.tabindex]="state().heir === null ? 0 : -1"
            (click)="choose.emit(null)"
          >
            <span>{{ nobody() }}</span>
            <span class="tick" aria-hidden="true">
              @if (state().heir === null) {
                <pv-icon name="check" [strokeWidth]="3" />
              }
            </span>
          </button>
          @for (animal of children(); track animal.id) {
            <button
              type="button"
              role="radio"
              [attr.data-heir]="animal.id"
              [attr.aria-checked]="state().heir === animal.id"
              [attr.tabindex]="state().heir === animal.id ? 0 : -1"
              (click)="choose.emit(animal.id)"
            >
              <pv-hatchery-animal [animal]="animal" [wanted]="none" full />
              <span class="tick" aria-hidden="true">
                @if (state().heir === animal.id) {
                  <pv-icon name="check" [strokeWidth]="3" />
                }
              </span>
            </button>
          }
        </div>
      </div>
    }
  `,
  styleUrl: './heir.scss',
})
export class HatcheryHeirComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly words = inject(HatcheryWords);
  private readonly i18n = inject(I18nService);

  readonly state = input.required<HatcheryState>();
  readonly choose = output<number | null>();

  /** No order is open any more that could want one of its moves for a child. */
  protected readonly none: ReadonlySet<number> = new Set();
  protected readonly children = computed(() => childrenOf(this.state()));
  /** Without a new one the old heir comes along again. */
  protected readonly nobody = computed(() => {
    const old = this.hatchery.heir();
    return old ? this.i18n.t('Keep {0} as heir', [this.words.who(old)]) : this.i18n.t('No heir');
  });
}
