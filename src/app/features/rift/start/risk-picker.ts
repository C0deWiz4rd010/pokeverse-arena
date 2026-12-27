import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { RISKS, RISK_MOST, SHARDS_PCT, SHARDS_PLAIN } from '../../../game/rift/risk';
import type { RiskLevel } from '../../../game/rift/types';
import { AnyFingerDirective } from '../controls/any-finger';
import { RISK_TEXTS } from './risks';

/**
 * How hard the next free run is, for whoever has won one. One line until it is opened, because on a phone
 * the Pokémon and the button to begin need the room.
 */
@Component({
  selector: 'pv-rift-risk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, RadioGroupDirective, TranslatePipe],
  template: `
    <details>
      <!-- A tabindex, because the gamepad looks for one. -->
      <summary tabindex="0">
        <pv-icon name="flame" />
        <strong>{{ 'Risk level {0}' | t: [chosen()] }}</strong>
        <span>
          @if (chosen()) {
            {{ '+{0}% Rift shards' | t: [chosen() * bonus] }}
          } @else {
            {{ 'You can go up to level {0}' | t: [most()] }}
          }
        </span>
      </summary>
      <p id="rift-risk-text">{{ 'Every level adds one thing to those before it.' | t }}</p>
      <div
        pvRadioGroup
        [attr.aria-label]="'Risk level for your next run' | t"
        aria-describedby="rift-risk-text"
      >
        @for (level of levels(); track level) {
          <button
            type="button"
            role="radio"
            pvAnyFinger
            [attr.aria-checked]="level === chosen()"
            [attr.tabindex]="level === chosen() ? 0 : -1"
            [attr.aria-disabled]="ready() ? null : true"
            (click)="choose.emit(level)"
          >
            <strong>
              {{ 'Risk level {0}' | t: [level] }}
              @if (level === chosen()) {
                <pv-icon name="check" [strokeWidth]="4" />
              }
            </strong>
            <span>{{ texts[level] | t }}</span>
            @if (level) {
              <em>{{ '+{0}% Rift shards' | t: [level * bonus] }}</em>
            }
          </button>
        }
      </div>
      @if (most() < last) {
        <p class="locked">
          {{
            'Risk level {0} is still locked. Win a free run at level {1} to open it.'
              | t: [most() + 1, most()]
          }}
        </p>
      }
      <p>{{ 'The first {0} Rift shards of a run bring no bonus.' | t: [plain] }}</p>
    </details>
  `,
  styleUrl: './risk-picker.scss',
})
export class RiftRiskComponent {
  /** The highest level that is open. */
  readonly most = input.required<RiskLevel>();
  readonly chosen = input.required<RiskLevel>();
  readonly ready = input(true);
  readonly choose = output<RiskLevel>();

  protected readonly levels = computed(() => RISKS.filter((level) => level <= this.most()));
  protected readonly texts = RISK_TEXTS;
  protected readonly bonus = SHARDS_PCT;
  protected readonly plain = SHARDS_PLAIN;
  protected readonly last = RISK_MOST;
}
