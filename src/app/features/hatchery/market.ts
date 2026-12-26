/** Who wants to move in this week, and what can be bought for the nest. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import type { IconName } from '../../core/ui/icon/icons.data';
import { ROOM } from '../../game/modes/hatchery/check';
import { wantedMoves } from '../../game/modes/hatchery/inherit';
import { visitorPrice } from '../../game/modes/hatchery/now';
import { PRICE } from '../../game/modes/hatchery/prices';
import { crowdOf } from '../../game/modes/hatchery/stable';
import type { HatcheryAction, HatcheryState } from '../../game/modes/hatchery/types';
import type { VisitorReason } from '../../game/modes/hatchery/visitors';
import { HatcheryAnimalComponent } from './animal-line';
import { HatcheryWords } from './hatchery-words';
import { HatcheryService } from './hatchery.service';
import { painted } from './painted';

type Upgrade = keyof HatcheryState['owned'];

export const UPGRADES: readonly {
  readonly what: Upgrade;
  readonly icon: IconName;
  readonly name: string;
  readonly text: string;
}[] = [
  {
    what: 'third',
    icon: 'heart',
    name: 'Third place',
    text: 'The one in the middle gets two partners: two eggs a week.',
  },
  { what: 'incubator', icon: 'egg', name: 'Incubator', text: 'New eggs hatch one week sooner.' },
  {
    what: 'bracer',
    icon: 'dna',
    name: 'Power Bracer',
    text: 'A parent passes on the value you choose.',
  },
];

/** Input: `state`. Outputs: `act`, `refused` = why a press does nothing. */
@Component({
  selector: 'pv-hatchery-market',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent, HatcheryAnimalComponent],
  template: `
    @if (visitors().length) {
      <section aria-labelledby="hatchery-visitors">
        <h3 id="hatchery-visitors" tabindex="-1">{{ 'Visitors this week' | t }}</h3>
        <ul>
          @for (one of visitors(); track one.animal.id) {
            <li>
              <pv-hatchery-animal [animal]="one.animal" [wanted]="wanted()" />
              @if (one.reason) {
                <p class="why"><pv-icon name="star" /> {{ one.reason }}</p>
              }
              <button
                type="button"
                class="btn"
                [attr.data-buy]="one.i"
                [attr.aria-disabled]="one.against ? true : null"
                (click)="one.against ? refused.emit(one.against) : act.emit({ t: 'buy', i: one.i })"
              >
                <span
                  >{{ 'Buy for {0} Taler' | t: [one.price]
                  }}<span class="sr-only">: {{ one.name }}</span></span
                >
              </button>
            </li>
          }
        </ul>
      </section>
    }
    @if (upgrades().length) {
      <section aria-labelledby="hatchery-upgrades">
        <h3 id="hatchery-upgrades" tabindex="-1">{{ 'For the nest' | t }}</h3>
        <ul>
          @for (one of upgrades(); track one.what) {
            <li>
              <p class="thing">
                <pv-icon [name]="one.icon" />
                <span
                  ><strong>{{ one.name | t }}</strong> {{ one.text | t }}</span
                >
              </p>
              <button
                type="button"
                class="btn"
                [attr.data-upgrade]="one.what"
                [attr.aria-disabled]="one.against ? true : null"
                (click)="
                  one.against
                    ? refused.emit(one.against)
                    : act.emit({ t: 'upgrade', what: one.what })
                "
              >
                <span
                  >{{ 'Buy for {0} Taler' | t: [one.price]
                  }}<span class="sr-only">: {{ one.name | t }}</span></span
                >
              </button>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styleUrl: './market.scss',
})
export class HatcheryMarketComponent {
  private readonly hatchery = inject(HatcheryService);
  private readonly i18n = inject(I18nService);
  private readonly words = inject(HatcheryWords);

  readonly state = input.required<HatcheryState>();
  readonly act = output<HatcheryAction>();
  readonly refused = output<string>();

  protected readonly wanted = computed(() => wantedMoves(this.state().orders));
  /** Worked out after the list is on screen, because it can take a while; for this list of visitors. */
  private readonly reasons = signal<{
    readonly of: HatcheryState['visitors'];
    readonly why: readonly (VisitorReason | null)[];
  } | null>(null);

  protected readonly visitors = computed(() => {
    const state = this.state();
    const own = this.reasons();
    const why = own?.of === state.visitors ? own.why : [];
    return state.visitors.flatMap((animal, i) => {
      if (!animal) return [];
      const price = visitorPrice(animal);
      const reason = why[i];
      return [
        {
          i: i as 0 | 1,
          animal,
          price,
          name: this.words.who(animal),
          reason: reason ? this.words.reason(reason, animal) : '',
          against:
            crowdOf(state) >= ROOM
              ? this.i18n.t('The stable is full. Sell or deliver a Pokémon first.')
              : this.againstPrice(price),
        },
      ];
    });
  });

  protected readonly upgrades = computed(() => {
    const { owned } = this.state();
    return UPGRADES.filter(({ what }) => !owned[what]).map((one) => ({
      ...one,
      price: PRICE[one.what],
      against: this.againstPrice(PRICE[one.what]),
    }));
  });

  constructor() {
    effect((onCleanup) => {
      const { visitors } = this.state();
      if (!visitors.some((one) => one)) return;
      let isOld = false;
      onCleanup(() => (isOld = true));
      void painted().then(() => {
        if (!isOld) this.reasons.set({ of: visitors, why: untracked(this.hatchery.reasons) });
      });
    });
  }

  private againstPrice(price: number): string {
    const missing = price - this.state().money;
    return missing > 0 ? this.i18n.t('You need {0} more Taler for that.', [missing]) : '';
  }
}
