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
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { Offer, RiftState } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { RiftFaceComponent } from '../cards/face';
import { AnyFingerDirective } from '../controls/any-finger';
import { offerCard } from './offer-card';

/** Whether there can be other cards: so many times for nothing, or for Sparks. */
export type Reroll =
  | { readonly left: number }
  | { readonly price: number; readonly sparks: number };

/**
 * Three cards, and one of them comes with you. It only reports what was chosen; the run decides what
 * follows and brings the next cards.
 */
@Component({
  selector: 'pv-rift-offer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AnyFingerDirective, IconComponent, PluralPipe, RiftFaceComponent, TranslatePipe],
  templateUrl: './offer.html',
  host: { class: 'cards-page' },
})
export class RiftOfferComponent {
  /** From a `computed`: every new list is a new offer. */
  readonly offers = input.required<readonly Offer[]>();
  /** What you have already, for sets and ranks, and what a heal is worth to you. */
  readonly state = input.required<RiftState>();
  readonly rerolls = input<Reroll | null>(null);
  /** Whether you may go on without a card. */
  readonly skippable = input(true);
  readonly skipText = input('Take nothing');
  /** Index of the chosen card. */
  readonly pick = output<number>();
  readonly reroll = output<void>();
  readonly skip = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly page = new CardPage({ news: () => this.offers(), heading: this.heading });
  protected readonly ready = this.page.ready;
  protected readonly cards = computed(() =>
    this.offers().map((offer) => offerCard(offer, this.state())),
  );

  protected choose(index: number): void {
    if (!this.page.done()) return;
    this.sfx.play(this.cards()[index]?.set?.step === 'new' ? 'levelup' : 'item');
    this.pick.emit(index);
  }

  protected anew(canPay: boolean): void {
    if (!canPay || !this.page.done()) return;
    this.sfx.play('tap');
    this.reroll.emit();
  }

  protected leave(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.skip.emit();
  }
}
