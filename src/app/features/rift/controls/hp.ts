import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { isLow } from './hud-state';

/** Your HP as a bar and as a number, in the fight and between two rooms. */
@Component({
  selector: 'pv-rift-hp',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  template: `
    <div
      class="hp"
      role="meter"
      aria-valuemin="0"
      [class.low]="low()"
      [attr.aria-label]="'HP' | t"
      [attr.aria-valuemax]="maxHp()"
      [attr.aria-valuenow]="hp()"
      [attr.aria-valuetext]="hp() + ' / ' + maxHp()"
    >
      <pv-icon [name]="low() ? 'heart-crack' : 'heart'" />
      <span class="bar"><span class="fill" [style.scale]="share() + ' 1'"></span></span>
      <span class="number">{{ hp() }} / {{ maxHp() }}</span>
    </div>
  `,
  styleUrl: './hp.scss',
})
export class RiftHpComponent {
  readonly hp = input.required<number>();
  readonly maxHp = input.required<number>();

  protected readonly low = computed(() => isLow(this.hp(), this.maxHp()));
  protected readonly share = computed(() => (this.maxHp() > 0 ? this.hp() / this.maxHp() : 0));
}
