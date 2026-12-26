import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { SpeciesNamePipe } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import type { BossCall } from './boss-feed';
import { BOSS_HINTS } from './run/names';

/**
 * The large words across the room when a boss comes, changes or falls. It stands in the live region
 * of the page, so it is also what a screen reader says about the boss.
 */
@Component({
  selector: 'pv-rift-boss-call',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SpeciesNamePipe, TranslatePipe],
  template: `
    @switch (call().kind) {
      @case ('comes') {
        <p class="title">{{ call().id | pvSpecies }}</p>
      }
      @case ('second') {
        <p class="title">{{ 'Phase 2' | t }}</p>
      }
      @case ('defeated') {
        <p class="title">{{ '{0} is defeated!' | t: [call().id | pvSpecies] }}</p>
      }
    }
    @if (hint(); as text) {
      <p class="hint">{{ text | t }}</p>
    }
  `,
  styleUrl: './boss-call.scss',
  host: { '[class]': 'call().kind + " " + call().side' },
})
export class RiftBossCallComponent {
  readonly call = input.required<BossCall>();

  /** Only during the countdown is there time to read more than two words. */
  protected readonly hint = computed(() => {
    const { kind, id } = this.call();
    return kind === 'comes' ? BOSS_HINTS[id][0] : null;
  });
}
