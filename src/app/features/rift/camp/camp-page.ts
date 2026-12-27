import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { SfxService } from '../../../core/audio/sfx.service';
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { CAMP_ITEMS, affordable, refusalOf, type CampItem } from '../../../game/rift/camp';
import { ownedCount } from '../../../game/rift/perks';
import { shardsOf } from '../../../game/rift/risk';
import { RiftFaceComponent } from '../cards/face';
import { RiftLayerComponent } from '../cards/layer';
import { AnyFingerDirective } from '../controls/any-finger';
import { ignoreRepeats } from '../controls/pause-dialog';
import { Settling } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { RiftHeroFaceComponent } from '../start/hero-face';
import { slugOf } from '../start/heroes';
import { RiftAskComponent } from './ask';
import { shelves, titleOf } from './goods';
import { purchase, type Purchase } from './purchase';

interface News {
  readonly good: boolean;
  readonly text: I18nText;
}

/**
 * The camp: what Rift shards are spent on, as a dialog over the page it was opened from. Every thing is
 * one large button that stays where it is when it was bought, so the focus always has a place to go
 * back to, and a gamepad gets past everything there is to read.
 */
@Component({
  selector: 'pv-rift-camp',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    ModalDirective,
    PluralPipe,
    RiftAskComponent,
    RiftFaceComponent,
    RiftHeroFaceComponent,
    RiftLayerComponent,
    TranslatePipe,
  ],
  templateUrl: './camp-page.html',
  styleUrl: './camp-page.scss',
})
export class RiftCampComponent {
  protected readonly menu = inject(OptionsMenu);
  protected readonly rift = inject(RiftService);
  private readonly names = inject(SpeciesNamesService);
  private readonly sfx = inject(SfxService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly shelves = computed(() => shelves(this.rift.meta()));
  protected readonly bought = computed(() => ownedCount(this.rift.meta().camp));
  protected readonly all = CAMP_ITEMS.length;
  /** What the open run has brought so far; it is yours as soon as that is over. */
  protected readonly more = computed(() => {
    const open = this.rift.open();
    return open ? shardsOf(open.state) : 0;
  });
  /** Nothing can be bought now, so it says where shards come from. */
  protected readonly isPoor = computed(() => !affordable(this.rift.meta()).length);

  private readonly wanted = signal<CampItem | null>(null);
  /** What you are asked about. Another tab may have spent the shards for it, and then nobody asks. */
  protected readonly asked = computed(() => {
    const item = this.wanted();
    return item && !refusalOf(this.rift.meta(), item) ? item : null;
  });
  /** What came of the last purchase. */
  protected readonly news = signal<News | null>(null);
  /** The second press of a double one lands on whatever lies under the question or under the door. */
  private readonly settling = new Settling();
  protected readonly ready = this.settling.ready;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    host.addEventListener('keydown', ignoreRepeats, true);
    this.settling.watch(host);
    this.settling.begin();
    this.destroyRef.onDestroy(() => this.settling.stop());
  }

  protected titleOf(item: CampItem): I18nText | string {
    return titleOf(item, (species) => this.names.name(slugOf(species)));
  }

  protected ask(item: CampItem): void {
    // It says on the card why not. A press that does not count takes no news away.
    if (!this.settling.allows() || refusalOf(this.rift.meta(), item)) return;
    this.sfx.play('tap');
    this.news.set(null);
    this.wanted.set(item);
  }

  protected leave(): void {
    if (this.settling.allows()) this.menu.close();
  }

  /** The question goes away first, and the page under it rests: nobody buys two things with one press. */
  protected async answer(yes: boolean): Promise<void> {
    const item = this.asked();
    this.wanted.set(null);
    this.settling.begin();
    if (!yes || !item) return this.sfx.play('back');
    const result = await purchase(this.rift, item);
    if (this.destroyRef.destroyed) return;
    this.sfx.play(result === 'done' ? 'item' : 'error');
    // Only when the page can be reached again: a screen reader does not hear what is said before.
    afterNextRender(() => this.news.set(this.newsOf(result, this.titleOf(item))), {
      injector: this.injector,
    });
  }

  private newsOf(result: Purchase, name: I18nText | string): News {
    switch (result) {
      case 'done':
        return { good: true, text: tr('{0} is yours now!', [name]) };
      case 'owned':
        return { good: true, text: tr('You already have {0}. Nothing was paid.', [name]) };
      case 'unsaved':
        return { good: false, text: tr('Could not be saved. Nothing was bought.') };
      default:
        return { good: false, text: tr('Your Rift shards are not enough. Nothing was bought.') };
    }
  }
}
