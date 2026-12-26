/** Between two rounds: new cards, charms, and what can be done with the deck. */
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { IconComponent } from '../../core/ui/icon/icon';
import { BOSS_EVERY, bossesFor } from '../../game/modes/poker/bosses';
import { charmOf, type Rarity } from '../../game/modes/poker/charms';
import { ALL_COUNT_FROM } from '../../game/modes/poker/combo';
import { baseChips } from '../../game/modes/poker/score';
import { charmValue } from '../../game/modes/poker/shop';
import { MAX_CHARMS } from '../../game/modes/poker/state';
import type { CharmId, PokerState } from '../../game/modes/poker/types';
import { focusTags, sharedTags } from './focus';
import { PokerCardComponent } from './hand-card';
import { HINTS, type Hint } from './hints';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import { PokerPriceComponent } from './price';
import { againstTrade, placeOf, priceOf, type ShopItem } from './reasons';
import { PokerSaidComponent, type Message } from './said';
import { PokerSignComponent } from './sign';

export const RARITY: Readonly<Record<Rarity, string>> = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
};

/** How the three cards on offer were drawn. */
const FITS = ['Fits your deck', 'Fits a little', 'Surprise'] as const;

/**
 * Inputs: `state` in the shop, `seed` of its run; `paid` = Marks for the round, null when this page
 * did not see it; `message` = what the last press brought, shown where it was pressed; `hint` = what
 * helps now. Outputs: `trade` = a press on an item, also one that is not possible now; `sell` a
 * charm; `next` round; `deck` = look at all cards; `details`.
 */
@Component({
  selector: 'pv-poker-shop',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    IconComponent,
    PokerCardComponent,
    PokerPriceComponent,
    PokerSaidComponent,
    PokerSignComponent,
  ],
  templateUrl: './shop.html',
  styleUrl: './shop.scss',
})
export class PokerShopComponent {
  private readonly traits = inject(PokerAssets).traits;
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(PokerWords);

  readonly state = input.required<PokerState>();
  readonly seed = input.required<string>();
  readonly paid = input<number | null>(null);
  readonly message = input<Message | null>(null);
  readonly hint = input<Hint | null>(null);
  readonly trade = output<ShopItem>();
  readonly sell = output<number>();
  readonly next = output<void>();
  readonly deck = output<void>();
  readonly details = output<void>();

  protected readonly hints = HINTS;
  protected readonly most = MAX_CHARMS;
  /** The rules grow in the next round, and this is the time to buy for it. */
  protected readonly grows = computed(() => this.state().round + 1 === ALL_COUNT_FROM);
  protected readonly focus = computed(() => focusTags(this.state().deck, this.traits()));

  protected readonly cards = computed(() =>
    this.state().shop!.cards.map((id, i) => {
      const mon = id === null ? null : this.traits()[id - 1]!;
      return {
        ...this.offer({ t: 'card', i }),
        i,
        // New offers are new cards that slide in; a bought one stays in its place.
        key: `${this.state().shop!.roll}:${i}`,
        mon,
        fits: FITS[i]!,
        tags: mon ? sharedTags(mon, this.focus()) : [],
        label: mon ? this.words.card(mon, baseChips(mon)) : '',
      };
    }),
  );
  protected readonly charms = computed(() =>
    this.state().shop!.charms.map((id, i) => ({
      ...this.offer({ t: 'charm', i }),
      i,
      id,
      rarity: id && RARITY[charmOf(id).rarity],
    })),
  );
  protected readonly evolve = computed(() => this.offer({ t: 'evolve' }));
  protected readonly release = computed(() => this.offer({ t: 'release' }));
  protected readonly reroll = computed(() => this.offer({ t: 'reroll' }));

  protected readonly own = computed(() =>
    this.state().charms.map((id, i) => ({ id, i, value: charmValue(id, this.state().stake) })),
  );

  /** The boss that comes next and the last one; near the end they are the same. */
  protected readonly bosses = computed(() => {
    const { deckId, round } = this.state();
    const all = bossesFor(this.seed(), deckId);
    const next = Math.floor(round / BOSS_EVERY);
    const last = all.length - 1;
    return [...new Set([next, last])].map((i) => ({
      id: all[i]!,
      title: i === last ? 'Final boss: {0}' : 'Next boss: {0}',
      round: (i + 1) * BOSS_EVERY,
    }));
  });

  protected icon(id: CharmId): string {
    return this.words.charm(id).charAt(0);
  }

  /** Price and state of an item; it stays pressable, for a press tells why it is not to be had. */
  private offer(item: ShopItem) {
    const state = this.state();
    return {
      item,
      at: placeOf(item),
      price: priceOf(state, item, this.traits()),
      off: againstTrade(this.i18n, state, item, this.traits()) !== null,
    };
  }
}
