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
import { tr } from '../../../core/i18n/i18n-params';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { REST_HEAL_PCT, healOf, restBoons } from '../../../game/rift/run';
import type { RiftState } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { RiftFaceComponent, type Face } from '../cards/face';
import { AnyFingerDirective } from '../controls/any-finger';
import { healCard, offerCard } from '../offer/offer-card';
import { boonText } from '../offer/offer-text';

interface Choice {
  readonly face: Face;
  readonly color: string;
  readonly shut: boolean;
}

/** A break: get HP back, or make one of your boons better. */
@Component({
  selector: 'pv-rift-rest',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, RiftFaceComponent, TranslatePipe],
  template: `
    <section aria-labelledby="rift-rest">
      <header class="cards-title">
        <pv-icon name="moon" />
        <h2 #heading id="rift-rest" tabindex="-1">{{ 'Rest' | t }}</h2>
        <p>
          {{
            (idle()
              ? 'There is nothing to do for you here now. Take a deep breath, then go on.'
              : 'Choose one thing before you go on.'
            ) | t
          }}
        </p>
      </header>
      <ul class="cards many">
        @for (choice of choices(); track $index) {
          <li [style.--i]="$index">
            <button
              type="button"
              class="card"
              pvAnyFinger
              [class.shut]="choice.shut"
              [style.--c]="choice.color"
              [attr.aria-disabled]="page.ready() && !choice.shut ? null : true"
              (click)="take($index)"
            >
              <pv-rift-face [face]="choice.face" />
            </button>
          </li>
        }
      </ul>
      <div class="cards-actions">
        <button
          type="button"
          class="btn"
          [class.btn-primary]="idle()"
          [class.btn-ghost]="!idle()"
          pvAnyFinger
          [attr.aria-disabled]="page.ready() ? null : true"
          (click)="goOn()"
        >
          {{ (idle() ? 'Go on' : 'Take nothing') | t }}
        </button>
      </div>
    </section>
  `,
  host: { class: 'cards-page' },
})
export class RiftRestComponent {
  readonly state = input.required<RiftState>();
  /** 0 is the heal, 1 the first boon that can still get better, and so on. */
  readonly rest = output<number>();
  readonly skip = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({
    news: () => this.state().room,
    heading: this.heading,
  });

  protected readonly choices = computed((): readonly Choice[] => {
    const state = this.state();
    const { color, ...face } = healCard(state, REST_HEAL_PCT);
    return [
      { color, face, shut: healOf(state, REST_HEAL_PCT) === 0 },
      ...restBoons(state).map(({ id }) => {
        const { color, ...face } = offerCard({ t: 'boon', id, rank: 2 }, state);
        const limit = tr('So far: {0}', [boonText(id, 1, state.risk)]);
        // The set stays as it is, so there is nothing to say about it.
        return { color, face: { ...face, limit, set: null }, shut: false };
      }),
    ];
  });

  /** With full HP and no boon to raise there is no choice, and the page must not ask for one. */
  protected readonly idle = computed(() => this.choices().every(({ shut }) => shut));

  protected take(index: number): void {
    if (this.choices()[index]?.shut || !this.page.done()) return;
    this.sfx.play(index === 0 ? 'heal' : 'levelup');
    this.rest.emit(index);
  }

  protected goOn(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.skip.emit();
  }
}
