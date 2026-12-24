import { Injectable, inject, signal } from '@angular/core';
import { WALLET_KEYS, readWallet, type Wallet } from '../../game/run/wallet';
import { SHOP_ITEMS, buyItem } from '../../game/shop/catalog';
import { SHOP_OWNED_KEY, ownsItem, readOwned, type OwnedItems } from '../../game/shop/owned';
import { SHOP_WORN_KEY, readWorn, wornItem, type Worn, type WornKind } from '../../game/shop/worn';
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
  private readonly worn = signal<Worn>(readWorn(this.save));

  constructor() {
    for (const key of [...WALLET_KEYS, SHOP_WORN_KEY]) {
      this.save.onExternalChange(key, () => this.refresh());
    }
  }

  /** Read coins and purchases again. Call it when a screen opens: other modes pay out too. */
  refresh(): void {
    this._owned.set(readOwned(this.save));
    this._wallet.set(readWallet(this.save));
    this.worn.set(readWorn(this.save));
  }

  /** The bought item of `kind` in use, or null. Reactive inside a computed. */
  wornOf(kind: WornKind): string | null {
    return wornItem(this.worn(), this.owned(), kind);
  }

  /** Use a bought item that is worn, not painted. False when it is not owned or not saved. */
  wear(id: string): boolean {
    this.refresh();
    const kind = SHOP_ITEMS.find((i) => i.id === id)?.kind;
    if (!kind || kind === 'accent' || !ownsItem(this.owned(), id)) return false;
    return this.saveWorn({ ...this.worn(), [kind]: id });
  }

  takeOff(kind: WornKind): boolean {
    this.refresh();
    const rest = { ...this.worn() };
    delete rest[kind];
    return this.saveWorn(rest);
  }

  private saveWorn(worn: Worn): boolean {
    if (!this.save.write(SHOP_WORN_KEY, worn)) return false;
    this.worn.set(worn);
    return true;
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
