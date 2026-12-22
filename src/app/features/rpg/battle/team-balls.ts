import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

export type BallState = 'ok' | 'ill' | 'out';

/** How many of a side's Pokémon can still fight: one ball each, out of six places. */
@Component({
  selector: 'pv-team-balls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <span class="balls" role="img" [attr.aria-label]="'{0} of {1} Pokémon can fight' | t: [left(), balls().length]">
      @for (b of places(); track $index) { <span class="ball" [attr.data-state]="b"></span> }
    </span>
  `,
  styles: `
    .balls { display: inline-flex; gap: 3px; }
    .ball {
      width: 13px;
      height: 13px;
      border-radius: 50%;
      border: 1px solid rgba(255, 255, 255, 0.35);
    }
    .ball[data-state='ok'],
    .ball[data-state='ill'] {
      border-color: #11122b;
      background: radial-gradient(circle, #fff 0 18%, #11122b 19% 30%, transparent 31%), linear-gradient(180deg, #ff5d6c 0 44%, #11122b 44% 56%, #f4f6ff 56%);
    }
    .ball[data-state='ill'] { filter: sepia(1) saturate(2.5); }
    .ball[data-state='out'] { background: #6b6e86; border-color: #11122b; }
  `,
})
export class TeamBallsComponent {
  readonly balls = input.required<readonly BallState[]>();
  protected readonly left = computed(() => this.balls().filter((b) => b !== 'out').length);
  protected readonly places = computed(() => [...this.balls(), ...Array<string>(Math.max(0, 6 - this.balls().length)).fill('none')]);
}
