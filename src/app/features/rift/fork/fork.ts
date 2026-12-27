import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { shardsMore } from '../../../game/rift/risk';
import { REST_HEAL_PCT, healOf, restBoons, rewardOf } from '../../../game/rift/run';
import type { RiftState, RoomKind, RoomSpec } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { RiftFaceComponent } from '../cards/face';
import { AnyFingerDirective } from '../controls/any-finger';
import { ROOM_FACES } from '../run/names';

/**
 * What a rest is worth to you now. It gives the least to whoever has lost nothing yet, and nobody should
 * find that out behind the door.
 */
function restNow(state: RiftState): I18nText {
  const heal = healOf(state, REST_HEAL_PCT);
  if (restBoons(state).length > 0)
    return heal ? tr('You would get back {0} HP now.', [heal]) : tr('Your HP are full.');
  return heal
    ? tr('You would get back {0} HP now. None of your cards can get better.', [heal])
    : tr('Nothing to gain right now: your HP are full, and none of your cards can get better.');
}

/** The doors to the next room. Each one says what is behind it and what you get there. */
@Component({
  selector: 'pv-rift-fork',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, PluralPipe, RiftFaceComponent, TranslatePipe],
  template: `
    <section aria-labelledby="rift-fork">
      <header class="cards-title">
        <pv-icon name="map-pin" />
        <h2 #heading id="rift-fork" tabindex="-1">{{ 'Choose a door' | t }}</h2>
        <p>{{ 'The next room is waiting behind it.' | t }}</p>
      </header>
      <ul class="cards two">
        @for (door of views(); track $index) {
          <li [style.--i]="$index">
            <button
              type="button"
              class="card"
              pvAnyFinger
              [style.--c]="door.color"
              [attr.aria-disabled]="page.ready() ? null : true"
              (click)="open($index)"
            >
              <pv-rift-face [face]="door.face" />
              @if (door.reward; as reward) {
                <span class="cards-foot">
                  <span class="sr-only">{{ 'Reward:' | t }}</span>
                  <span>
                    <pv-icon name="sparkles" />
                    {{ reward.sparks | tn: '{0} Spark' : '{0} Sparks' }}
                  </span>
                  <span>
                    <pv-icon name="gem" />
                    {{ reward.shards | tn: '{0} Rift shard' : '{0} Rift shards' }}
                  </span>
                </span>
              }
            </button>
          </li>
        }
      </ul>
    </section>
  `,
  host: { class: 'cards-page' },
})
export class RiftForkComponent {
  readonly doors = input.required<readonly RoomKind[]>();
  /** How you stand before them. */
  readonly state = input.required<RiftState>();
  /** Index of the chosen door. */
  readonly door = output<number>();

  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  /** The one behind the doors. */
  private readonly room = computed(() => this.state().room + 1);
  protected readonly page = new CardPage({ news: () => this.room(), heading: this.heading });

  protected readonly views = computed(() =>
    this.doors().map((kind) => {
      const { icon, name, text, color } = ROOM_FACES[kind];
      const fights = kind === 'fight' || kind === 'elite' || kind === 'boss';
      return {
        color,
        face: { icon, name, text: tr(text), limit: kind === 'rest' ? restNow(this.state()) : null },
        reward: fights ? this.rewardOf(kind) : null,
      };
    }),
  );

  /** With the bonus of the level of risk, so that the doors add up to what is counted at the end. */
  private rewardOf(kind: RoomSpec['kind']): { readonly sparks: number; readonly shards: number } {
    const { sparks, shards } = rewardOf(kind, this.room());
    return { sparks, shards: shardsMore(this.state(), shards) };
  }

  protected open(index: number): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.door.emit(index);
  }
}
