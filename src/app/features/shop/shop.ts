import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChildren,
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
import { FRAME_IDS, frameItem, frameOf, frameStyle } from '../../game/shop/frames';
import { accentItem, ownsItem } from '../../game/shop/owned';
import { ShopItemComponent } from './shop-item';

interface ShopCard {
  readonly item: ShopItem;
  readonly theme: AccentTheme;
  readonly owned: boolean;
  readonly worn: boolean;
}

interface FrameCard {
  readonly item: ShopItem;
  /** The frame in the colours shown right now. */
  readonly style: ReturnType<typeof frameStyle>;
  readonly owned: boolean;
  readonly worn: boolean;
}

/** The coin shop: colours and card frames for coins won in the game. No real money, no chance. */
@Component({
  selector: 'pv-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    LocaleNumberPipe,
    PageHeaderComponent,
    IconComponent,
    ShopItemComponent,
  ],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
})
export class ShopComponent {
  protected readonly shop = inject(ShopStore);
  protected readonly theme = inject(ThemeService);
  private readonly confirm = inject(ConfirmService);
  private readonly toasts = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  private readonly items = viewChildren(ShopItemComponent);

  protected readonly cards = computed<readonly ShopCard[]>(() => {
    const owned = this.shop.owned();
    return this.theme.themes.flatMap((theme) => {
      const item = SHOP_ITEMS.find((i) => i.id === accentItem(theme.id));
      if (!item) return [];
      const has = ownsItem(owned, item.id);
      return [{ item, theme, owned: has, worn: has && this.theme.themeId() === theme.id }];
    });
  });
  protected readonly ownedCount = computed(() => this.cards().filter((c) => c.owned).length);

  protected readonly frames = computed<readonly FrameCard[]>(() => {
    const owned = this.shop.owned();
    const worn = this.shop.wornOf('frame');
    // The frames follow the colour on screen, which may be one that is only tried on.
    const previewId = this.theme.previewId();
    const colours = this.theme.themes.find((t) => t.id === previewId) ?? this.theme.current();
    return FRAME_IDS.flatMap((id) => {
      const item = SHOP_ITEMS.find((i) => i.id === frameItem(id));
      if (!item) return [];
      const style = frameStyle(id, colours.accent, colours.accent2);
      return [{ item, style, owned: ownsItem(owned, item.id), worn: worn === item.id }];
    });
  });
  protected readonly ownedFrames = computed(() => this.frames().filter((c) => c.owned).length);
  /** Frame tried on at the sample card; like a colour, it is never saved. */
  private readonly tried = signal<string | null>(null);
  protected readonly triedFrame = computed(
    () => this.frames().find((c) => c.item.id === this.tried() && !c.owned) ?? null,
  );
  /** What the sample card wears. */
  protected readonly sample = computed(
    () => this.triedFrame() ?? this.frames().find((c) => c.worn) ?? null,
  );

  constructor() {
    this.shop.refresh();
    // A colour that was only tried on stays behind, however the page is left.
    this.destroyRef.onDestroy(() => this.theme.preview(null));
  }

  protected takeOff(): void {
    this.theme.setTheme(DEFAULT_THEME);
  }

  /** The same button ends the try. */
  protected tryOn({ theme }: ShopCard): void {
    this.theme.preview(this.theme.previewId() === theme.id ? null : theme.id);
  }

  protected tryFrame({ item }: FrameCard): void {
    this.tried.update((id) => (id === item.id ? null : item.id));
  }

  protected wearFrame({ item }: FrameCard): void {
    this.tried.set(null);
    this.shop.wear(item.id);
  }

  protected takeFrameOff(): void {
    this.shop.takeOff('frame');
  }

  /** Buy `item` after asking; what is bought is worn at once. */
  protected async buy(item: ShopItem): Promise<void> {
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
      if (result === 'bought') this.wearBought(item);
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

  private wearBought({ id, kind }: ShopItem): void {
    if (kind === 'frame') {
      if (frameOf(id)) this.shop.wear(id);
      // Whatever was tried on: the card now shows the frame that was bought.
      this.tried.set(null);
      return;
    }
    const theme = this.theme.themes.find((t) => accentItem(t.id) === id);
    if (theme) this.theme.setTheme(theme.id);
  }

  /** While the dialog was open another tab may have spent the coins, and the button is gone. */
  private focusCard(id: string): void {
    if (this.destroyRef.destroyed) return;
    afterNextRender(
      () =>
        this.items()
          .find((card) => card.item().id === id)
          ?.focus(),
      { injector: this.injector },
    );
  }
}
