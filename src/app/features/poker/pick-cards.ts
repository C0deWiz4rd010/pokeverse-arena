/** The whole deck to choose from: evolve one card, release up to two, or just look at it. */
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import type { Trait } from '../../core/api/trait-index';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { PluralPipe } from '../../core/i18n/i18n.pipes';
import { IconComponent } from '../../core/ui/icon/icon';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { wordsOf } from '../../game/modes/poker/combo';
import { baseChips } from '../../game/modes/poker/score';
import { evolutionsOf } from '../../game/modes/poker/shop';
import { MIN_DECK } from '../../game/modes/poker/state';
import {
  FEATURES,
  WORDS,
  type Feature,
  type PokerAction,
  type PokerState,
} from '../../game/modes/poker/types';
import { PokerDialogComponent } from './dialog';
import { focusTags, sharedTags } from './focus';
import { PokerCardComponent, type CardTag } from './hand-card';
import { PokerAssets } from './poker-assets';
import { PokerWords } from './poker-words';
import { PokerPriceComponent } from './price';
import { priceOf } from './reasons';
import { PokerSignComponent } from './sign';

export type PickKind = 'evolve' | 'release' | 'deck';
type Order = 'color' | 'type' | 'chips';

const ORDERS: readonly { readonly id: Order; readonly name: string }[] = [
  { id: 'color', name: 'Color' },
  { id: 'type', name: 'Type' },
  { id: 'chips', name: 'Chips' },
];
const TITLES: Readonly<Record<PickKind, string>> = {
  evolve: 'Which card do you want to evolve?',
  release: 'Which cards do you want to release?',
  deck: 'Your deck',
};
/** Cards that one release takes at most. */
const MAX_RELEASE = 2;

/**
 * Inputs: `kind`; `state` in the shop (or in a round, only to look). Outputs: `act` = the action to
 * apply, `closed`.
 */
@Component({
  selector: 'pv-poker-pick-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    PluralPipe,
    IconComponent,
    RadioGroupDirective,
    PokerDialogComponent,
    PokerCardComponent,
    PokerPriceComponent,
    PokerSignComponent,
  ],
  templateUrl: './pick-cards.html',
  styleUrl: './pick-cards.scss',
})
export class PokerPickCardsComponent {
  private readonly traits = inject(PokerAssets).traits;
  private readonly i18n = inject(I18nService);
  protected readonly words = inject(PokerWords);

  readonly kind = input.required<PickKind>();
  readonly state = input.required<PokerState>();
  readonly act = output<PokerAction>();
  readonly closed = output<void>();

  protected readonly orders = ORDERS;
  protected readonly order = signal<Order>('color');
  /** Slots of the deck. */
  protected readonly picked = signal<readonly number[]>([]);
  /** What the chosen card shall become. */
  private readonly branch = signal<number | null>(null);
  protected readonly refused = signal<string | null>(null);

  protected readonly title = computed(() => this.i18n.t(TITLES[this.kind()]));
  protected readonly focus = computed(() => focusTags(this.state().deck, this.traits()));

  /** The cards in the chosen order; to evolve, only those that can. */
  protected readonly cards = computed(() => {
    const traits = this.traits();
    const order = this.order();
    const rank = (mon: Trait): number =>
      order === 'chips' ? 0 : WORDS[order].indexOf(wordsOf(mon, order)[0]!);
    return this.state()
      .deck.map((id, slot) => ({ slot, mon: traits[id - 1]! }))
      .filter(({ mon }) => this.kind() !== 'evolve' || evolutionsOf(mon.id, traits).length)
      .sort((a, b) => rank(a.mon) - rank(b.mon) || baseChips(b.mon) - baseChips(a.mon))
      .map(({ slot, mon }) => ({
        slot,
        mon,
        tags: sharedTags(mon, this.focus()),
        label: this.words.card(mon, baseChips(mon)),
      }));
  });

  /** What the chosen card can become, with what that changes. */
  protected readonly branches = computed(() => {
    const [slot] = this.picked();
    if (this.kind() !== 'evolve' || slot === undefined) return [];
    const mon = this.traits()[this.state().deck[slot]! - 1]!;
    return evolutionsOf(mon.id, this.traits()).map((next) => ({
      mon: next,
      from: baseChips(mon),
      to: baseChips(next),
      lost: tagsBeyond(mon, next),
      gained: tagsBeyond(next, mon),
    }));
  });
  /** The only one, or the one that was pressed. */
  protected readonly target = computed(() => {
    const all = this.branches();
    return all.length === 1 ? all[0]! : (all.find(({ mon }) => mon.id === this.branch()) ?? null);
  });

  protected readonly price = computed(() => {
    const kind = this.kind();
    return kind === 'deck' ? 0 : priceOf(this.state(), { t: kind }, this.traits());
  });
  /** How many cards may go. */
  protected readonly most = computed(() =>
    Math.min(MAX_RELEASE, this.state().deck.length - MIN_DECK),
  );
  protected readonly ready = computed(() =>
    this.kind() === 'evolve' ? this.target() !== null : this.picked().length > 0,
  );

  /** The words of the button; with its price they are one sentence. */
  protected readonly action = computed(() => {
    const target = this.target();
    if (this.kind() === 'release') {
      return this.i18n.plural(
        Math.max(1, this.picked().length),
        'Release {0} card',
        'Release {0} cards',
      );
    }
    return target
      ? this.i18n.t('Evolve into {0}', [this.words.species(target.mon.id)])
      : this.i18n.t('Evolve');
  });

  protected pick(slot: number): void {
    this.refused.set(null);
    this.branch.set(null);
    const picked = this.picked();
    if (picked.includes(slot)) this.picked.set(picked.filter((one) => one !== slot));
    else if (this.kind() === 'evolve') this.picked.set([slot]);
    else if (picked.length < this.most()) this.picked.set([...picked, slot]);
    else {
      this.refused.set(
        this.i18n.plural(
          this.most(),
          'You can release only {0} card now.',
          'You can release only {0} cards per shop.',
        ),
      );
    }
  }

  protected become(id: number): void {
    this.refused.set(null);
    this.branch.set(id);
  }

  protected done(): void {
    const [slot] = this.picked();
    const target = this.target();
    if (this.kind() === 'release' && this.picked().length) {
      this.act.emit({ t: 'release', slots: this.picked() });
    } else if (slot !== undefined && target) {
      this.act.emit({ t: 'evolve', slot, to: target.mon.id });
    } else {
      this.refused.set(
        this.i18n.t(this.branches().length ? 'Now pick what it becomes.' : 'First pick a card.'),
      );
    }
  }
}

/** The words of a species that another one does not have. */
const tagsBeyond = (mon: Trait, other: Trait): readonly CardTag[] =>
  FEATURES.flatMap((feature: Feature) =>
    wordsOf(mon, feature)
      .filter((word) => !wordsOf(other, feature).includes(word))
      .map((word) => ({ feature, word })),
  );
