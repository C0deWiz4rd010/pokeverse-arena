import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import type { ShopItem } from '../../game/shop/catalog';

/**
 * The one buy card: name, state in words and the buttons for it. The preview picture is projected
 * into it, because every kind of item looks different.
 */
@Component({
  selector: 'pv-shop-item',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, LocaleNumberPipe, IconComponent],
  templateUrl: './shop-item.html',
  styleUrl: './shop-item.scss',
})
export class ShopItemComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly item = input.required<ShopItem>();
  readonly balance = input.required<number>();
  readonly owned = input(false);
  readonly worn = input(false);
  /** Shown right now without being owned. */
  readonly trying = input(false);
  readonly buy = output<void>();
  readonly wear = output<void>();
  readonly takeOff = output<void>();
  /** Start trying it on, or stop when `trying`. */
  readonly tryOn = output<void>();

  /** Coins still needed to buy it. */
  protected readonly missing = computed(() => Math.max(0, this.item().price - this.balance()));

  constructor() {
    // Another tab may buy this item or spend the coins, and then a button here goes away. The
    // effect runs before the card is drawn again, so it still sees where the focus was.
    effect(() => {
      this.owned();
      this.missing();
      const at = document.activeElement;
      if (!at || !this.host.contains(at)) return;
      afterNextRender(
        () => {
          if (!at.isConnected) this.focus();
        },
        { injector: this.injector },
      );
    });
  }

  /** Focus the main button, or the name when there is none. */
  focus(): void {
    (
      this.host.querySelector<HTMLElement>('.act') ?? this.host.querySelector<HTMLElement>('h3')
    )?.focus({ preventScroll: true });
  }

  /** Scroll the button that ends the try out from under the sample, which now stays on top. */
  revealTry(): void {
    this.host.querySelector<HTMLElement>('.try')?.scrollIntoView?.({ block: 'nearest' });
  }

  protected act(): void {
    if (!this.owned()) this.buy.emit();
    else if (this.worn()) this.takeOff.emit();
    else this.wear.emit();
  }
}
