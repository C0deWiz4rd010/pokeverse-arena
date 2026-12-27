/** The end of the tutorial: one offer as after every fight, and a word on the way. */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { FAMILIES } from '../../../game/rift/boons';
import { rollOffer } from '../../../game/rift/offers';
import { CardMenu } from '../cards/card-menu';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { RiftOfferComponent } from '../offer/offer';
import { freshState } from '../run/rift-run';

/** Always the same three cards: they are only there to be looked at. */
const SEED = 'tutorial';

@Component({
  selector: 'pv-rift-lesson-done',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, TranslatePipe],
  template: `
    <section aria-labelledby="rift-taught">
      <header class="cards-title">
        <pv-icon name="check" />
        <h2 #heading id="rift-taught" tabindex="-1" aria-describedby="rift-taught-text">
          {{ 'You are ready!' | t }}
        </h2>
        <p id="rift-taught-text">
          {{
            'Now you know everything you need. If you want to practise again, you find the tutorial in the help.'
              | t
          }}
        </p>
      </header>
      <div class="cards-actions">
        <button
          type="button"
          class="btn btn-primary"
          pvAnyFinger
          [attr.aria-disabled]="page.ready() ? null : true"
          (click)="go()"
        >
          {{ 'Go on' | t }}
        </button>
      </div>
    </section>
  `,
  host: { class: 'cards-page' },
})
export class RiftLessonDoneComponent {
  readonly done = output<void>();
  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => true, heading: this.heading });

  protected go(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.done.emit();
  }
}

@Component({
  selector: 'pv-rift-lesson-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RiftLessonDoneComponent, RiftOfferComponent, TranslatePipe],
  template: `
    @if (picked()) {
      <pv-rift-lesson-done (done)="done.emit()" />
    } @else {
      <p class="cards-news">
        {{ 'After every fight you choose a card. It helps you until the run is over.' | t }}
      </p>
      <pv-rift-offer
        [offers]="offers"
        [state]="state"
        [skipText]="'Skip the tutorial'"
        (pick)="picked.set(true)"
        (skip)="done.emit()"
      />
    }
  `,
  // No run and no fight that the pause menu could tell anything about.
  providers: [{ provide: CardMenu, useValue: null }],
  styles: ':host { display: contents; }',
})
export class RiftLessonCardsComponent {
  readonly done = output<void>();
  /** A card has to be taken, as after a fight; the way out is only one out of the tutorial. */
  protected readonly picked = signal(false);
  protected readonly state = { ...freshState(), phase: 'offer' } as const;
  protected readonly offers = rollOffer(this.state, FAMILIES.slice(0, 4), SEED);
}
