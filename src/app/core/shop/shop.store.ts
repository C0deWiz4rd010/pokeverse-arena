import { Injectable, inject, signal } from '@angular/core';
import { WALLET_KEYS, readWallet, type Wallet } from '../../game/run/wallet';
import { buyItem } from '../../game/shop/catalog';
import { SHOP_OWNED_KEY, readOwned, type OwnedItems } from '../../game/shop/owned';
import { SaveService } from '../storage/save.service';
import { ThemeService } from '../theme/theme.service';

export type Purchase = 'bought' | 'owned' | 'coins' | 'unknown' | 'unsaved';

/** The player's purchases and the coins left. Import it from lazy pages only. */
@Injectable({ providedIn: 'root' })
export class ShopStore {
  private readonly save = inject(SaveService);
  private readonly theme = inject(ThemeService);

  private readonly _owned = signal<OwnedItems>(readOwned(this.save));
  private readonly _wallet = signal<Wallet>(readWallet(this.save));
  readonly owned = this._owned.asReadonly();
  readonly wallet = this._wallet.asReadonly();

  constructor() {
    for (const key of WALLET_KEYS) this.save.onExternalChange(key, () => this.refresh());
  }

  /** Read coins and purchases again. Call it when a screen opens: other modes pay out too. */
  refresh(): void {
    this._owned.set(readOwned(this.save));
    this._wallet.set(readWallet(this.save));
  }

  /**
   * Buy item `id`. Coins and purchases are read from storage first, because another tab may have
   * spent since. The one write below is both the item and the payment, so neither exists alone.
   */
  buy(id: string): Purchase {
    this.refresh();
    const result = buyItem(this.owned(), id, this.wallet().balance);
    if (!result.ok) return result.why;
    if (!this.save.write(SHOP_OWNED_KEY, result.owned)) return 'unsaved';
    this.refresh();
    this.theme.refreshOwned();
    return 'bought';
  }
}
