import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RpgService } from '../rpg.service';
import { ITEMS, ITEM_ORDER } from '../../../game/rpg/items-catalog';
import {
  QUANTITIES,
  buyLimit,
  martStock,
  needsConfirm,
  premierBonus,
  resolveQuantity,
  sellPrice,
  sellable,
  unitPrice,
  type Quantity,
} from '../../../game/rpg/shop';
import { shopDiscount } from '../../../game/rpg/boons';
import type { ItemId } from '../../../game/rpg/rpg-types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { LocaleNumberPipe } from '../../../core/i18n/i18n.pipes';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { INPUT_HUB } from '../../../core/input/input-hub';

type Mode = 'buy' | 'sell';

interface Row {
  readonly id: ItemId;
  readonly name: string;
  readonly desc: string;
  readonly owned: number;
  /** How many this press would move; 0 = not possible. */
  readonly qty: number;
  readonly unit: number;
  readonly total: number;
  readonly after: number;
  readonly soldOut: boolean;
  readonly bonus: number;
}

/** Poké Mart — buy in quantities, or sell from the Bag at half price. */
@Component({
  selector: 'pv-rpg-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LocaleNumberPipe, RadioGroupDirective],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
})
export class ShopComponent {
  protected readonly svc = inject(RpgService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly modes: readonly { readonly id: Mode; readonly label: string }[] = [
    { id: 'buy', label: 'Buy' },
    { id: 'sell', label: 'Sell' },
  ];
  protected readonly quantities = QUANTITIES;
  protected readonly mode = signal<Mode>('buy');
  protected readonly quantity = signal<Quantity>(1);
  /** The valuable sale waiting for a yes. */
  protected readonly asking = signal<ItemId | null>(null);

  constructor() {
    // opened from a scrolled map: start at the top, where the money is
    afterNextRender(() => this.host.scrollIntoView?.({ block: 'start' }));
    // Escape / X steps back, mirroring the field menu.
    inject(DestroyRef).onDestroy(
      inject(INPUT_HUB).push({
        level: 'menu',
        press: ({ action, repeat }) => {
          if (action !== 'cancel' && action !== 'menu') return false;
          if (!repeat) {
            if (this.asking()) this.cancelSale();
            else this.svc.closeMenu();
          }
          return true;
        },
      }),
    );
  }

  /** Haggler (Boulder Badge) trims every price by 10 %. */
  protected readonly discount = computed(() => shopDiscount(this.svc.badges()));

  protected readonly rows = computed<Row[]>(() => {
    const g = this.svc.game();
    if (!g) return [];
    const picked = this.quantity();
    const selling = this.mode() === 'sell';
    const ids = selling ? ITEM_ORDER.filter((id) => sellable(id) && (g.bag[id] ?? 0) > 0) : martStock(g.badges);
    return ids.map((id) => {
      const owned = g.bag[id] ?? 0;
      const keyItem = ITEMS[id].category === 'key';
      const unit = selling ? sellPrice(id) : unitPrice(id, this.discount());
      const limit = selling ? owned : buyLimit(g, id, this.discount());
      // key items only ever come in ones
      const wanted = !selling && keyItem ? 1 : resolveQuantity(picked, limit);
      const qty = wanted >= 1 && wanted <= limit ? wanted : 0;
      // shown even when it is out of reach
      const total = unit * (qty || (typeof picked === 'number' && !keyItem ? picked : 1));
      return {
        id,
        name: ITEMS[id].name,
        desc: ITEMS[id].desc,
        owned,
        qty,
        unit,
        total,
        after: selling ? g.money + total : g.money - total,
        soldOut: !selling && keyItem && owned > 0,
        bonus: selling ? 0 : premierBonus(id, qty),
      };
    });
  });

  protected setMode(mode: Mode): void {
    this.mode.set(mode);
    this.asking.set(null);
  }

  protected setQuantity(quantity: Quantity): void {
    this.quantity.set(quantity);
    this.asking.set(null);
  }

  protected act(row: Row): void {
    if (!row.qty) return;
    if (this.mode() === 'buy') {
      if (this.svc.buyItems(row.id, row.qty, this.discount())) {
        this.svc.showToast(row.bonus ? 'Bought! A Premier Ball comes free.' : `Bought ${row.name}!`);
      }
    } else if (needsConfirm(row.id)) {
      this.asking.set(row.id);
      this.focusAfterRender('.no');
    } else {
      this.sell(row);
    }
  }

  protected sell(row: Row): void {
    this.asking.set(null);
    if (this.svc.sellItems(row.id, row.qty)) this.svc.showToast(`Sold ${row.name}.`);
    this.focusAfterRender('.act:not(:disabled), .seg [aria-checked="true"]');
  }

  protected cancelSale(): void {
    const id = this.asking();
    this.asking.set(null);
    this.focusAfterRender(`[data-item="${id}"]`);
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
