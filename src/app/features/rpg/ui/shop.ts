import { ChangeDetectionStrategy, Component, HostListener, computed, inject } from '@angular/core';
import { RpgService } from '../rpg.service';
import { ITEMS } from '../../../game/rpg/items-catalog';
import { MART_STOCK, buyPrice } from '../../../game/rpg/shop';
import { shopDiscount } from '../../../game/rpg/boons';
import type { ItemId } from '../../../game/rpg/rpg-types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleNumberPipe } from '../../../core/i18n/i18n.pipes';
import { OverlayService } from '../../../core/ui/modal/overlay.service';

/** Poké Mart — buy items with the player's money. */
@Component({
    imports: [TranslatePipe, LocaleNumberPipe],
selector: 'pv-rpg-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="shop">
      <header class="shop-head">
        <strong>{{ 'Poké Mart' | t }}</strong>
        @if (discount() < 1) { <span class="boon" [attr.title]="'Boulder Badge boon' | t">{{ '🪨 Haggler −10 %' | t }}</span> }
        <span class="money">{{ svc.money() | pvNumber }} ₽</span>
      </header>
      <ul class="stock">
        @for (id of stock; track id) {
          <li class="item">
            <span class="name">{{ name(id) | t }}</span>
            <span class="desc">{{ desc(id) | t }}</span>
            <span class="own">×{{ svc.itemCount(id) }}</span>
            <button
              type="button"
              class="buy"
              [attr.aria-label]="soldOut(id) ? ('Owned: {0}' | t: [name(id)] : true) : ('Buy {0} for {1} ₽' | t: [name(id), (price(id) | pvNumber)] : [0])"
              [disabled]="svc.money() < price(id) || soldOut(id)"
              (click)="buy(id)"
            >
              {{ soldOut(id) ? ('Owned' | t) : (price(id) | pvNumber) + ' ₽' }}
            </button>
          </li>
        }
      </ul>
      <button class="leave" type="button" data-pad-back (click)="svc.closeMenu()">{{ 'Leave ›' | t }}</button>
    </div>
  `,
  styleUrl: './shop.scss',
})
export class ShopComponent {
  protected readonly svc = inject(RpgService);
  protected readonly stock = MART_STOCK;
  private readonly overlays = inject(OverlayService);

  /** Escape / X leaves the shop, mirroring the field menu. */
  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || this.overlays.anyOpen()) return;
    if (e.key === 'Escape' || e.key === 'x' || e.key === 'X') {
      e.preventDefault();
      this.svc.closeMenu();
    }
  }

  /** Haggler (Boulder Badge) trims every price by 10 %. */
  protected readonly discount = computed(() => shopDiscount(this.svc.badges()));

  protected name(id: ItemId): string { return ITEMS[id].name; }
  protected desc(id: ItemId): string { return ITEMS[id].desc; }
  protected price(id: ItemId): number { return Math.round(buyPrice(id) * this.discount()); }
  /** Key items are owned once — the Mart stops selling them after that. */
  protected soldOut(id: ItemId): boolean {
    return ITEMS[id].category === 'key' && this.svc.itemCount(id) > 0;
  }

  protected buy(id: ItemId): void {
    if (this.svc.spend(this.price(id))) {
      this.svc.addItem(id, 1);
      this.svc.showToast(`Bought ${this.name(id)}!`);
    }
  }
}
