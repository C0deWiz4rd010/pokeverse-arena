import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  viewChild,
  type OutputEmitterRef,
} from '@angular/core';
import { Router } from '@angular/router';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { SfxService } from '../../../core/audio/sfx.service';
import { I18nFormat } from '../../../core/i18n/i18n-format';
import { I18nService } from '../../../core/i18n/i18n.service';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { PayoutLineComponent } from '../../../core/ui/payout-line/payout-line';
import { shareOrCopy } from '../../../core/ui/share';
import { ToastService } from '../../../core/ui/toast/toast.service';
import { dailyKey } from '../../../game/daily/day-key';
import { roomReached } from '../../../game/rift/bank';
import { familyOf } from '../../../game/rift/boons';
import { CAMP_ITEMS, affordable, refusalOf } from '../../../game/rift/camp';
import { DAILY_COINS, dailyCoins, wasLastStart } from '../../../game/rift/daily';
import { TICK_RATE, idiv } from '../../../game/rift/fixed';
import { ROOMS } from '../../../game/rift/map';
import { RISK_MOST, shardsOf } from '../../../game/rift/risk';
import { buildRiftShare } from '../../../game/rift/share';
import type { RiftState } from '../../../game/rift/types';
// Only the toast; the Daybook itself stays out of this chunk.
import { toastShare } from '../../daybook/share-toast';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { offerText } from '../offer/offer-text';
import { RiftOptionsButtonComponent } from '../options/options-button';
import { RiftService } from '../rift.service';
import { slugOf } from '../start/heroes';
import { RISK_TEXTS } from '../start/risks';

/** How a run went and what stays of it. A chunk of its own: nobody needs it before the first fight. */
@Component({
  selector: 'pv-rift-end',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    PayoutLineComponent,
    PluralPipe,
    RiftOptionsButtonComponent,
    SpeciesNamePipe,
    TranslatePipe,
  ],
  templateUrl: './end.html',
  styleUrl: './end.scss',
  host: { class: 'cards-page' },
})
export class RiftEndComponent {
  readonly state = input.required<RiftState>();
  /** The next run is being started. */
  readonly busy = input(false);
  readonly playAgain = output<void>();
  readonly another = output<void>();

  protected readonly rift = inject(RiftService);
  private readonly sfx = inject(SfxService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly toasts = inject(ToastService);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => this.state(), heading: this.heading });
  protected readonly may = () => this.page.done();

  protected readonly rooms = ROOMS;
  protected readonly shards = computed(() => shardsOf(this.state()));
  /** The part of them that the level of risk has brought. */
  protected readonly riskBonus = computed(() => this.shards() - this.state().shards);
  /** A level that this run has opened, with what it adds. */
  protected readonly opened = computed(() => {
    const level = this.rift.opened();
    return level && !this.rift.isTrial() ? { level, text: RISK_TEXTS[level] } : null;
  });
  /** Nothing is left to open, and that is worth a word too. */
  protected readonly isTop = computed(
    () => this.state().won && !this.state().daily && this.state().risk === RISK_MOST,
  );

  /** In a free run this win would have opened a level, so it says why it did not. */
  protected readonly couldOpen = computed(() => {
    const { won, daily, risk } = this.state();
    return won && daily && risk >= this.rift.meta().risk;
  });

  /** Coins of the Daily Run, by the rules; what the limit of the day left of them is in the payout. */
  protected readonly coins = computed(() => {
    const state = this.state();
    if (!state.daily) return null;
    const won = state.won ? DAILY_COINS.won : 0;
    const zones = idiv(dailyCoins(state) - won, DAILY_COINS.zone);
    return { zones, won, isPaid: this.rift.meta().settled.includes(this.rift.over()?.seed ?? '') };
  });
  protected readonly perZone = DAILY_COINS.zone;
  /** Going on was the third time in this room, and not a fight, that has ended it. */
  protected readonly restarted = computed(() => wasLastStart(this.state()));
  /** The save counts that third time too, but no room has begun with it. */
  protected readonly restarts = computed(() => this.state().restarts - (this.restarted() ? 1 : 0));

  protected readonly reached = computed(() => roomReached(this.state()));
  protected readonly hero = computed(() => slugOf(this.state().species));
  /** Whoever goes down has no HP left; whoever stops has. */
  protected readonly quit = computed(() => !this.state().won && this.state().hp > 0);
  protected readonly time = computed(() => {
    const seconds = Math.round(this.state().ticks / TICK_RATE);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  });

  /** Why the shards of this run do not count, or not yet. */
  protected readonly note = computed(() => {
    if (this.rift.isTrial()) return 'This run was not saved, so its Rift shards do not count.';
    return this.rift.isUnsaved()
      ? 'Your browser cannot save right now, so this run does not count yet.'
      : null;
  });

  /** Coins of the first win: this one, or an earlier one that has got the rest just now. */
  protected readonly firstWin = computed(() => {
    const payout = this.rift.firstWin();
    if (!payout || this.rift.isTrial()) return null;
    return this.state().won || payout.granted ? payout : null;
  });

  protected readonly build = computed(() => {
    const { boons, items } = this.state().build;
    return [
      ...boons.map((boon) => ({
        ...offerText({ t: 'boon', ...boon }),
        color: typeColorVar(familyOf(boon.id)),
        rank: boon.rank === 2 ? boon.rank : null,
      })),
      ...items.map((id) => ({
        ...offerText({ t: 'item', id }),
        color: 'var(--accent-2)',
        rank: null,
      })),
    ];
  });

  /**
   * What can be bought in the camp now, one sign for each kind of thing; else how many shards the next
   * thing still needs. Null = nothing is left to buy, or this run does not count.
   */
  protected readonly camp = computed(() => {
    if (this.note()) return null;
    const meta = this.rift.meta();
    const kinds = affordable(meta).map(({ kind }) => kind);
    const now: { readonly icon: IconName; readonly name: string }[] = [];
    if (kinds.some((kind) => kind !== 'hero' && kind !== 'pack')) {
      now.push({ icon: 'heart', name: 'An easier start' });
    }
    if (kinds.includes('pack')) now.push({ icon: 'target', name: 'Two new items' });
    if (kinds.includes('hero')) now.push({ icon: 'swords', name: 'A new Pokémon' });
    const missing = CAMP_ITEMS.filter((item) => refusalOf(meta, item) === 'shards');
    if (!now.length && !missing.length) return null;
    return { now, short: Math.min(...missing.map(({ price }) => price)) - meta.shards };
  });

  /** The help that was switched on. That is no blame: everybody plays as it suits them. */
  protected readonly help = computed(() => {
    const { tempo, warnPct, damagePct } = this.state().eased;
    return [
      { name: 'Tempo', value: tempo },
      { name: 'Warnings', value: warnPct },
      { name: 'Damage you take', value: damagePct },
    ].filter(({ value }) => value !== 100);
  });

  protected go(where: OutputEmitterRef<void>): void {
    if (this.busy() || !this.page.done()) return;
    this.sfx.play('tap');
    where.emit();
  }

  /** Only a Daily Run is the same for everybody, so only that can be compared. */
  protected async share(): Promise<void> {
    const over = this.rift.over();
    if (!over?.day || !this.page.done()) return;
    const { day, seed, state } = over;
    const { streak } = this.rift.daily();
    const text = buildRiftShare(
      { day, seed, state, streak: day === dailyKey() ? streak : 0 },
      {
        t: (key, params) => this.i18n.t(key, params),
        plural: (count, one, other) => this.i18n.plural(count, one, other),
        date: (key) => (this.i18n.isGerman() ? this.format.date(key) : key),
      },
    );
    toastShare(this.toasts, await shareOrCopy({ text }));
  }

  protected saveAgain(): void {
    if (this.page.done()) void this.rift.settleAgain();
  }

  protected leave(): void {
    if (this.page.done()) void this.router.navigateByUrl('/play');
  }
}
