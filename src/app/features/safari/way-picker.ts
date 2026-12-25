/** The ways of an area (on foot, rod, surf) as segments. Switching is free. */
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { waysOf } from '../../game/modes/safari/areas';
import { SAFARI_NAMES } from '../../game/modes/safari/names';
import type { SafariArea, Way } from '../../game/modes/safari/types';
import { SafariGlyphComponent } from './glyph';

/**
 * Inputs: `area`; `way` = the chosen one; `label` = translated name of the group; `locked` = the
 * page ignores presses for a moment. Output: `pick`, also for the way that is chosen already.
 */
@Component({
  selector: 'pv-safari-way-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, SafariGlyphComponent, RadioGroupDirective],
  template: `
    <div class="ways" pvRadioGroup [class.single]="ways().length === 1" [attr.aria-label]="label()">
      @for (one of ways(); track one) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="one === way()"
          [attr.tabindex]="one === way() ? 0 : -1"
          [attr.aria-disabled]="locked() || null"
          (click)="pick.emit(one)"
        >
          @switch (one) {
            @case ('foot') {
              <pv-safari-glyph name="steps" />
            }
            @case ('rod') {
              <pv-icon name="fish" />
            }
            @case ('surf') {
              <pv-icon name="waves" />
            }
          }
          {{ names[one] | t }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .ways {
      display: flex;
      gap: 2px;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    button {
      scroll-margin-block: var(--space-3) var(--clear, 0);
      display: flex;
      flex: 1 1 0;
      align-items: center;
      justify-content: center;
      gap: var(--space-1);
      min-width: 0;
      min-height: var(--tap);
      padding: 0 var(--space-1);
      border: 0;
      border-radius: calc(var(--radius-sm) - 1px);
      background: none;
      color: var(--text-dim);
      font-size: var(--fs-sm);
    }
    /* Not by colour alone: the chosen way is also filled, bold and underlined. */
    button[aria-checked='true'] {
      background: color-mix(in srgb, var(--accent) 22%, transparent);
      box-shadow: inset 0 -3px 0 var(--accent);
      color: var(--text);
      font-weight: 700;
    }
    .single button[aria-checked='true'] {
      background: none;
      box-shadow: none;
    }
    /* Three narrow cards side by side: the words matter more than the signs. */
    @container (max-width: 14rem) {
      button {
        font-size: var(--fs-xs);
      }
      pv-icon,
      pv-safari-glyph {
        display: none;
      }
    }
    @media (forced-colors: active) {
      button[aria-checked='true'] {
        outline: 2px solid Highlight;
        outline-offset: -3px;
      }
    }
  `,
})
export class SafariWayPickerComponent {
  readonly area = input.required<SafariArea>();
  readonly way = input.required<Way>();
  readonly label = input.required<string>();
  readonly locked = input(false);
  readonly pick = output<Way>();

  protected readonly names = SAFARI_NAMES.way;
  protected readonly ways = computed(() => waysOf(this.area()));
}
