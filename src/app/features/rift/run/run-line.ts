import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { zoneOf } from '../../../game/rift/rooms';
import { maxHpOf } from '../../../game/rift/run';
import type { RiftState } from '../../../game/rift/types';
import { RiftHpComponent } from '../controls/hp';
import { RiftPauseButtonComponent } from '../controls/pause-button';
import type { InputMode } from '../controls/rift-input';
import { ZONE_NAMES } from './names';
import { RiftProgressComponent } from './progress';

/** How the run stands, above every page of cards: where you are, your HP, your Sparks, the way out. */
@Component({
  selector: 'pv-rift-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RiftHpComponent, RiftPauseButtonComponent, RiftProgressComponent, TranslatePipe],
  template: `
    <strong class="zone">{{ zone() | t }}</strong>
    <pv-rift-progress [state]="state()" />
    <pv-rift-hp [hp]="state().hp" [maxHp]="maxHp()" />
    <pv-rift-pause-button [mode]="mode()" (pause)="menu.emit()" />
  `,
  styleUrl: './run-line.scss',
})
export class RiftRunLineComponent {
  readonly state = input.required<RiftState>();
  readonly mode = input.required<InputMode>();
  readonly menu = output<void>();

  protected readonly zone = computed(() => ZONE_NAMES[zoneOf(this.state().room)]);
  protected readonly maxHp = computed(() => maxHpOf(this.state()));
}
