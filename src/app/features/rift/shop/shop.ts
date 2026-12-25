import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { tr } from '../../../core/i18n/i18n-params';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { BUY_HEAL, PRICES, SHOP_HEAL_PCT, healOf, maxHpOf } from '../../../game/rift/run';
import type { Offer, RiftState } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { RiftFaceComponent } from '../cards/face';
import { AnyFingerDirective } from '../controls/any-finger';
import { offerCard } from '../offer/offer-card';

/** The trader: three cards, a heal and new cards, as long as the Sparks last. */
@Component({
  selector: 'pv-rift-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    NgTemplateOutlet,
    PluralPipe,
    RiftFaceComponent,
    TranslatePipe,
  ],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
  host: { class: 'cards-page' },
})
export class RiftShopComponent {
  readonly state = input.required<RiftState>();
  /** From a `computed`: every new list is a new page to read. */
  readonly offers = input.required<readonly Offer[]>();
  /** 0 to 2 are the cards, 3 is the heal. */
  readonly buy = output<number>();
  readonly reroll = output<void>();
  readonly leave = output<void>();

  private readonly sfx = inject(SfxService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => this.offers(), heading: this.heading });

  protected readonly prices = PRICES;
  protected readonly healSlot = BUY_HEAL;
  protected readonly cards = computed(() =>
    this.offers().map((offer) => ({
      ...offerCard(offer, this.state()),
      // Sparks for a heal that heals nothing would be lost.
      full: offer.t === 'heal' && healOf(this.state(), offer.pct) === 0,
    })),
  );
  protected readonly heal = computed(() => healOf(this.state(), SHOP_HEAL_PCT));
  /** Your HP as they are, and as they would be after the heal. */
  protected readonly hp = computed(() => {
    const { hp } = this.state();
    const max = maxHpOf(this.state());
    return {
      now: tr('You now have {0} of {1} HP.', [hp, max]),
      then: tr('Then you have {0} of {1} HP.', [hp + this.heal(), max]),
    };
  });
  private readonly room = computed(() => this.state().room);
  /** What you have just bought, to say that it worked. */
  protected readonly bought = linkedSignal<number, 'card' | 'heal' | null>({
    source: this.room,
    computation: () => null,
  });

  /** So many Sparks are missing for it. */
  protected short(price: number): number {
    return Math.max(0, price - this.state().sparks);
  }

  protected take(slot: number): void {
    const isHeal = slot === BUY_HEAL;
    const isFull = isHeal ? this.heal() === 0 : this.cards()[slot]!.full;
    if (isFull || this.short(isHeal ? PRICES.heal : PRICES.card) || !this.page.done()) return;
    this.sfx.play(isHeal ? 'heal' : 'item');
    this.bought.set(isHeal ? 'heal' : 'card');
    this.buy.emit(slot);
  }

  protected anew(): void {
    if (this.short(PRICES.reroll) || !this.page.done()) return;
    this.sfx.play('tap');
    this.bought.set(null);
    this.reroll.emit();
  }

  protected goOn(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.leave.emit();
  }
}
