import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
} from '@angular/core';
import { LocaleNumberPipe, PluralPipe } from '../../core/i18n/i18n.pipes';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ShopStore } from '../../core/shop/shop.store';
import { DEFAULT_THEME, ThemeService, type AccentTheme } from '../../core/theme/theme.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { IconComponent } from '../../core/ui/icon/icon';
import { PageHeaderComponent } from '../../core/ui/page-header/page-header';
import { ToastService } from '../../core/ui/toast/toast.service';
import { SHOP_ITEMS, type ShopItem } from '../../game/shop/catalog';
import { accentItem, ownsItem } from '../../game/shop/owned';

interface ShopCard {
  readonly item: ShopItem;
  readonly theme: AccentTheme;
  readonly state: 'worn' | 'owned' | 'affordable' | 'short';
  /** Coins still needed to buy it. */
  readonly missing: number;
}

/** The coin shop: accent colours for coins won in the game. No real money, no chance. */
@Component({
  selector: 'pv-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, PluralPipe, LocaleNumberPipe, PageHeaderComponent, IconComponent],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
})
export class ShopComponent {
  protected readonly shop = inject(ShopStore);
  private readonly theme = inject(ThemeService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly cards = computed<readonly ShopCard[]>(() => {
    const owned = this.shop.owned();
    const balance = this.shop.wallet().balance;
    return this.theme.themes.flatMap((theme) => {
      const item = SHOP_ITEMS.find((i) => i.id === accentItem(theme.id));
      if (!item) return [];
      const missing = Math.max(0, item.price - balance);
      const state = !ownsItem(owned, item.id)
        ? missing
          ? 'short'
          : 'affordable'
        : this.theme.themeId() === theme.id
          ? 'worn'
          : 'owned';
      return [{ item, theme, state, missing } as const];
    });
  });
  protected readonly ownedCount = computed(
    () => this.cards().filter((c) => c.state === 'owned' || c.state === 'worn').length,
  );

  constructor() {
    this.shop.refresh();
  }

  /** The one button of a card: buy, wear or take off, whatever its label says. */
  protected act(card: ShopCard): void {
    if (card.state === 'affordable') void this.buy(card);
    else this.theme.setTheme(card.state === 'worn' ? DEFAULT_THEME : card.theme.id);
  }

  private async buy({ item, theme }: ShopCard): Promise<void> {
    const name = this.i18n.t(item.name);
    const yes = await this.confirm.ask({
      title: 'Buy {0}?',
      text: 'It costs {1} coins. You will have {2} left.',
      params: [
        name,
        this.i18n.formatNumber(item.price),
        this.i18n.formatNumber(this.shop.wallet().balance - item.price),
      ],
      confirm: 'Buy',
    });
    if (yes) {
      const result = this.shop.buy(item.id);
      if (result === 'bought') this.theme.setTheme(theme.id);
      this.toasts.show(
        result === 'bought'
          ? { title: this.i18n.t('{0} is yours now!', [name]), icon: 'gem', kind: 'info' }
          : result === 'owned'
            ? {
                title: this.i18n.t('You already have {0}. Nothing was paid.', [name]),
                icon: 'check',
                kind: 'info',
              }
            : {
                title:
                  result === 'coins'
                    ? 'You do not have enough coins. Nothing was bought.'
                    : 'Could not be saved. Nothing was bought.',
                icon: 'triangle-alert',
                kind: 'error',
              },
      );
    }
    this.focusCard(item.id);
  }

  /** While the dialog was open another tab may have spent the coins, and the button is gone. */
  private focusCard(id: string): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () => {
        const card = this.host.nativeElement.querySelector(`[data-item="${id}"]`);
        (card?.querySelector('button') ?? card?.querySelector('h3'))?.focus({
          preventScroll: true,
        });
      },
      { injector: this.injector },
    );
  }
}
