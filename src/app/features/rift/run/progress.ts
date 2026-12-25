import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ROOMS_PER_ZONE } from '../../../game/rift/map';
import type { RiftState } from '../../../game/rift/types';

/** How a room of the zone stands: behind you, around you, or still to come. */
export type RoomStep = 'done' | 'here' | 'ahead';

/** Before a door the room is done, and you are in none. */
export function roomSteps({ room, phase }: Pick<RiftState, 'room' | 'phase'>): readonly RoomStep[] {
  const at = room % ROOMS_PER_ZONE;
  return Array.from({ length: ROOMS_PER_ZONE }, (_, i) => {
    if (i < at || (i === at && phase === 'fork')) return 'done';
    return i === at ? 'here' : 'ahead';
  });
}

/** The five rooms of the zone and your Sparks: in the fight below your HP, between fights beside it. */
@Component({
  selector: 'pv-rift-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, PluralPipe, TranslatePipe],
  template: `
    <span class="chip">
      <span class="dots" aria-hidden="true">
        @for (step of steps(); track $index) {
          <span class="dot" [class]="step" [class.boss]="$last">
            @if (step === 'done') {
              <pv-icon name="check" [strokeWidth]="4" />
            } @else if ($last) {
              <pv-icon name="skull" [strokeWidth]="2.5" />
            }
          </span>
        }
      </span>
      <span aria-hidden="true">{{ number() }}/{{ steps().length }}</span>
      <span class="sr-only">{{ label() | t: [number(), steps().length] }}</span>
    </span>
    <span class="chip">
      <pv-icon class="spark" name="sparkles" />
      <span aria-hidden="true">{{ state().sparks }}</span>
      <span class="sr-only">{{ state().sparks | tn: '{0} Spark' : '{0} Sparks' }}</span>
    </span>
  `,
  styleUrl: './progress.scss',
})
export class RiftProgressComponent {
  readonly state = input.required<Pick<RiftState, 'room' | 'phase' | 'sparks'>>();

  protected readonly steps = computed(() => roomSteps(this.state()));
  protected readonly number = computed(() => (this.state().room % ROOMS_PER_ZONE) + 1);
  protected readonly label = computed(() =>
    this.state().phase === 'fork' ? '{0} of {1} rooms done' : 'Room {0} of {1}',
  );
}
