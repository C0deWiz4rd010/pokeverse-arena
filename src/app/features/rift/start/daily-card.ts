import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { spriteUrl } from '../../../core/utils/dex';
import { ROOMS } from '../../../game/rift/map';
// Only the clock; the Daybook itself stays out of this chunk.
import { injectCountdown } from '../../daybook/countdown';
import { AnyFingerDirective } from '../controls/any-finger';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { slugOf } from './heroes';

/**
 * The Daily Run on the start page: who plays today and how it stands, in three lines. Everything else is
 * on its page (`daily/daily-page.ts`), so that the choice of a Pokémon for a free run keeps its place on a
 * phone, and so that nobody spends the only try of the day with one press.
 */
@Component({
  selector: 'pv-rift-daily-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, SpeciesNamePipe, TranslatePipe],
  template: `
    <button
      type="button"
      class="card"
      pvAnyFinger
      [attr.data-state]="rift.daily().state"
      [attr.aria-disabled]="ready() ? null : true"
      (click)="open()"
    >
      <img [src]="picture()" alt="" width="96" height="96" />
      <span class="about">
        <strong>{{ 'Daily Run' | t }}: {{ slug() | pvSpecies }}</strong>
        <span class="state">
          <pv-icon [name]="state().icon" />{{ state().text.text | t: state().text.params }}
        </span>
        <span class="facts">
          <span>{{ 'Streak {0}' | t: [rift.daily().streak] }}</span>
          <span>
            @if (left().hours) {
              {{ 'New in {0} h {1} min' | t: [left().hours, left().minutes] }}
            } @else {
              {{ 'New in {0} min' | t: [left().minutes] }}
            }
          </span>
        </span>
      </span>
      <pv-icon class="go" name="arrow-right" />
    </button>
    @if (menu.failed() === 'daily') {
      <p role="alert">
        {{ 'The Daily Run did not load. Check your connection and try again.' | t }}
      </p>
    }
  `,
  styleUrl: './daily-card.scss',
})
export class RiftDailyCardComponent {
  /** Cards wait a moment before they can be pressed, see `CardPage`. */
  readonly ready = input(true);
  /** Asked with every press. */
  readonly may = input<() => boolean>(() => true);

  protected readonly rift = inject(RiftService);
  protected readonly menu = inject(OptionsMenu);
  protected readonly left = injectCountdown();
  protected readonly slug = computed(() => slugOf(this.rift.daily().hero));
  protected readonly picture = computed(() => spriteUrl(this.rift.daily().hero));

  protected readonly state = computed((): { readonly icon: IconName; readonly text: I18nText } => {
    const { state, isOld, run, rooms } = this.rift.daily();
    if (isOld) return { icon: 'refresh-cw', text: tr('Your older Daily Run is still open') };
    if (state === 'done') {
      return { icon: 'check', text: tr('{0} of {1} rooms done', [rooms, ROOMS]) };
    }
    if (run) {
      return {
        icon: 'refresh-cw',
        text: tr('You are in room {0} of {1}', [run.state.room + 1, ROOMS]),
      };
    }
    const coins = this.rift.coinsLeft();
    const most = coins === 1 ? 'Up to {0} coin today' : 'Up to {0} coins today';
    return { icon: 'gem', text: coins ? tr(most, [coins]) : tr('Daily coin limit reached.') };
  });

  constructor() {
    // The page may stay open over midnight, and then the card is another one.
    effect(() => {
      this.left();
      untracked(() => this.rift.lookAtDay());
    });
  }

  protected open(): void {
    if (this.may()()) void this.menu.open('daily');
  }
}
