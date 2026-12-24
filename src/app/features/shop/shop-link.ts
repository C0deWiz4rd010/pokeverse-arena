import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ShopStore } from '../../core/shop/shop.store';
import { IconComponent } from '../../core/ui/icon/icon';
import { canBuySomething } from '../../game/shop/catalog';

/** For an end screen: the way to the coin shop, only when the coins are enough for something. */
@Component({
  selector: 'pv-shop-link',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IconComponent],
  template: `@if (show) {
    <a class="btn ghost" routerLink="/shop">
      <pv-icon name="gem" /> {{ 'Go to the Coin Shop' | t }}
    </a>
  }`,
  styles: `
    :host {
      display: contents;
    }
    a {
      min-height: var(--tap);
    }
  `,
})
export class ShopLinkComponent {
  /** Decided once: a link that goes away when another tab spends the coins would lose the focus. */
  protected readonly show: boolean;

  constructor() {
    const shop = inject(ShopStore);
    // The screen that shows this has just paid out.
    shop.refresh();
    this.show = canBuySomething(shop.owned(), shop.wallet().balance);
  }
}
