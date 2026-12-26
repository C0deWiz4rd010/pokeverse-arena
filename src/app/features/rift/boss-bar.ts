import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import type { BossView } from './controls/hud-state';

/**
 * Name and HP of the boss, with a mark where its second phase begins. It lies between the tags of the
 * HUD: upright below your own HP across the whole width, otherwise in the free middle of the top edge.
 */
@Component({
  selector: 'pv-rift-boss-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SpeciesNamePipe, TranslatePipe],
  template: `
    <div
      class="boss"
      role="meter"
      aria-valuemin="0"
      [class.second]="boss().phase === 2"
      [attr.aria-label]="boss().id | pvSpecies"
      [attr.aria-valuemax]="boss().maxHp"
      [attr.aria-valuenow]="boss().hp"
      [attr.aria-valuetext]="boss().hp + ' / ' + boss().maxHp"
    >
      <span class="head">
        <pv-icon name="skull" />
        <span class="name">{{ boss().id | pvSpecies }}</span>
        @if (boss().phase === 2) {
          <span class="phase">{{ 'Phase 2' | t }}</span>
        }
      </span>
      <span class="bar">
        <span class="lost" [style.scale]="share() + ' 1'"></span>
        <span class="fill" [style.scale]="share() + ' 1'"></span>
        <span class="half"></span>
      </span>
    </div>
  `,
  styleUrl: './boss-bar.scss',
  host: { '[class.swap]': 'swap()' },
})
export class RiftBossBarComponent {
  readonly boss = input.required<BossView>();
  /** Your HP and the pause button have changed places. */
  readonly swap = input(false);

  protected readonly share = computed(() => {
    const { hp, maxHp } = this.boss();
    return maxHp > 0 ? hp / maxHp : 0;
  });
}
