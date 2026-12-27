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
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { PayoutLineComponent } from '../../../core/ui/payout-line/payout-line';
import { roomReached } from '../../../game/rift/bank';
import { familyOf } from '../../../game/rift/boons';
import { CAMP_ITEMS, affordable, refusalOf } from '../../../game/rift/camp';
import { TICK_RATE } from '../../../game/rift/fixed';
import { ROOMS } from '../../../game/rift/map';
import type { RiftState } from '../../../game/rift/types';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { offerText } from '../offer/offer-text';
import { RiftOptionsButtonComponent } from '../options/options-button';
import { RiftService } from '../rift.service';
import { slugOf } from '../start/heroes';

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
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  protected readonly page = new CardPage({ news: () => this.state(), heading: this.heading });
  protected readonly may = () => this.page.done();

  protected readonly rooms = ROOMS;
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

  protected saveAgain(): void {
    if (this.page.done()) void this.rift.settleAgain();
  }

  protected leave(): void {
    if (this.page.done()) void this.router.navigateByUrl('/play');
  }
}
