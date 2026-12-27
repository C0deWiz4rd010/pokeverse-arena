import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
} from '@angular/core';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { spriteUrl } from '../../../core/utils/dex';
import {
  bookOf,
  everythingIn,
  seenIn,
  type FamilyPage,
  type ItemEntry,
} from '../../../game/rift/book';
import { partOf } from '../../../game/rift/boons';
import { RISK_MOST } from '../../../game/rift/risk';
import { RiftLayerComponent } from '../cards/layer';
import { AnyFingerDirective } from '../controls/any-finger';
import { ignoreRepeats } from '../controls/pause-dialog';
import { FAMILY_NAMES, PART_NAMES, boonText, offerText, setText } from '../offer/offer-text';
import { Settling } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { BOSS_HINTS, ZONE_NAMES } from '../run/names';
import { slugOf } from '../start/heroes';
import { RiftFoldComponent } from './fold';
import { FOE_WORDS, NEEDS } from './words';

/**
 * The collector's book: every card, item, foe and boss of the rift, and with whom you have won. What you
 * have not met yet has an empty place and says where to look for it. In chapters that fold, so that the
 * first look shows how much of each you have.
 */
@Component({
  selector: 'pv-rift-book',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    ModalDirective,
    RiftFoldComponent,
    RiftLayerComponent,
    SpeciesNamePipe,
    TranslatePipe,
  ],
  templateUrl: './book-page.html',
  // The same kind of page as the camp, with its way out always in sight.
  styleUrls: ['../camp/camp-page.scss', './book-page.scss'],
})
export class RiftBookComponent {
  protected readonly menu = inject(OptionsMenu);
  private readonly rift = inject(RiftService);

  private readonly book = computed(() => bookOf(this.rift.meta()));
  private readonly all = computed(() => everythingIn(this.book()));
  protected readonly found = computed(() => seenIn(this.all()));
  protected readonly most = computed(() => this.all().length);
  protected readonly risk = computed(() => this.rift.meta().risk);
  protected readonly riskMost = RISK_MOST;

  protected readonly families = computed(() => this.book().families.map(chapterOf));
  protected readonly items = computed(() => this.book().items.map(itemOf));
  protected readonly zones = computed(() => this.book().zones);
  protected readonly heroes = computed(() => this.book().heroes);
  protected readonly wins = computed(() => this.heroes().filter(({ won }) => won).length);

  /** Everything in short, each line with its number. */
  protected readonly sums = computed(() => {
    const zones = this.zones();
    const cards = this.families().flatMap(({ boons }) => boons);
    const foes = zones.flatMap((zone) => zone.foes);
    const bosses = zones.map(({ boss }) => boss);
    return [
      { text: '{0} of {1} cards', have: seenIn(cards), all: cards.length },
      { text: '{0} of {1} items', have: seenIn(this.items()), all: this.items().length },
      { text: '{0} of {1} foes', have: seenIn(foes), all: foes.length },
      { text: '{0} of {1} bosses', have: seenIn(bosses), all: bosses.length },
    ];
  });

  protected readonly seenIn = seenIn;
  protected readonly zoneNames = ZONE_NAMES;
  protected readonly foeWords = FOE_WORDS;
  protected readonly bossHints = BOSS_HINTS;
  protected readonly picture = spriteUrl;
  protected readonly slugOf = slugOf;

  /** The second press of a double one lands on whatever lies under the button that led here. */
  private readonly settling = new Settling();
  protected readonly ready = this.settling.ready;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    host.addEventListener('keydown', ignoreRepeats, true);
    this.settling.watch(host);
    this.settling.begin();
    inject(DestroyRef).onDestroy(() => this.settling.stop());
  }

  protected leave(): void {
    if (this.settling.allows()) this.menu.close();
  }
}

/** A family with the words of its cards; those you have never seen keep theirs for themselves. */
function chapterOf({ family, boons }: FamilyPage) {
  return {
    family,
    icon: TYPE_ICONS[family],
    color: typeColorVar(family),
    name: FAMILY_NAMES[family],
    have: seenIn(boons),
    boons: boons.map(({ id, seen }) => ({
      id,
      seen,
      part: PART_NAMES[partOf(id)],
      ranks: [boonText(id, 1), boonText(id, 2)],
      limit: offerText({ t: 'boon', id, rank: 1 }).limit,
      needs: NEEDS[id] ?? null,
    })),
    sets: [
      { text: 'With 2 different cards:', what: setText(family, 2) },
      { text: 'With all 4 cards:', what: setText(family, 4) },
    ],
  };
}

const itemOf = (item: ItemEntry) => ({ ...item, ...offerText({ t: 'item', id: item.id }) });
