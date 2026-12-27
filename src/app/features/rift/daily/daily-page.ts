import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { SpeciesNamePipe } from '../../../core/api/species-names';
import { SfxService } from '../../../core/audio/sfx.service';
import { tr } from '../../../core/i18n/i18n-params';
import { PluralPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../core/ui/icon/icon';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { spriteUrl } from '../../../core/utils/dex';
import { DAILY_COIN_CAP } from '../../../game/modes/rewards';
import { DAILY_COINS, DAILY_RISK } from '../../../game/rift/daily';
import { idiv } from '../../../game/rift/fixed';
import { ROOMS, ROOMS_PER_ZONE } from '../../../game/rift/map';
import { shardsOf } from '../../../game/rift/risk';
import { maxHpOf } from '../../../game/rift/run';
import { injectCountdown } from '../../daybook/countdown';
import { RiftLayerComponent } from '../cards/layer';
import { AnyFingerDirective } from '../controls/any-finger';
import { RiftHpComponent } from '../controls/hp';
import { ignoreRepeats } from '../controls/pause-dialog';
import { Settling } from '../offer/settle';
import { OptionsMenu } from '../options/options-menu';
import { RiftService } from '../rift.service';
import { placeText } from '../run/names';
import { RiftHeroFaceComponent } from '../start/hero-face';
import { slugOf } from '../start/heroes';
import { RISK_TEXTS } from '../start/risks';
import { RiftDailyAskComponent } from './daily-ask';
import { goingOn } from './going-on';

/**
 * The Daily Run, as a dialog over the start page: who plays, what is different, what it brings and what
 * going on costs. There is only one try a day, so nobody begins it without having been told.
 */
@Component({
  selector: 'pv-rift-daily',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    ModalDirective,
    PluralPipe,
    RiftDailyAskComponent,
    RiftHeroFaceComponent,
    RiftHpComponent,
    RiftLayerComponent,
    SpeciesNamePipe,
    TranslatePipe,
  ],
  templateUrl: './daily-page.html',
  // The same kind of page as the camp, with its way out always in sight.
  styleUrls: ['../camp/camp-page.scss', './daily-page.scss'],
})
export class RiftDailyComponent {
  protected readonly menu = inject(OptionsMenu);
  protected readonly rift = inject(RiftService);
  private readonly sfx = inject(SfxService);

  protected readonly left = injectCountdown();
  protected readonly daily = this.rift.daily;
  protected readonly run = computed(() => this.daily().run?.state ?? null);
  protected readonly place = computed(() => placeText(this.run()!.room));
  protected readonly maxHp = computed(() => maxHpOf(this.run()!));
  protected readonly shards = computed(() => {
    const run = this.run();
    return run ? shardsOf(run) : 0;
  });
  protected readonly isLast = computed(() => this.daily().next === 'defeat');
  /** Coins for the cleared zones, which the run gets at once when going on ends it. */
  private readonly due = computed(() =>
    this.isLast() ? DAILY_COINS.zone * idiv(this.run()!.room, ROOMS_PER_ZONE) : 0,
  );
  /** The limit of today would cut them. Tomorrow it would not. */
  private readonly isCut = computed(() => this.due() > this.rift.coinsLeft());
  protected readonly goingOn = computed(() =>
    goingOn(this.run()!, this.daily().next, this.due() > 0 && !this.isCut()),
  );
  /** Whether the open run still brings coins that the limit has a say in. */
  private readonly hasMore = computed(
    () => this.run() !== null && (!this.isLast() || this.isCut()),
  );
  /** Whether there is still something to earn: not when all that is left to do is to look at the result. */
  protected readonly canEarn = computed(() => this.canBegin() || this.hasMore());
  /** What to do about a limit that is reached, or that cuts what is due. */
  protected readonly limitAdvice = computed(() => {
    if (this.rift.coinsLeft() && !this.isCut()) return null;
    return this.hasMore()
      ? 'You can also finish this run tomorrow and get its coins then.'
      : 'You can still play for your streak and for Rift shards.';
  });
  /** Today's run waits, whether or not an older one is still open. */
  protected readonly canBegin = computed(() => this.daily().state === 'open');

  protected readonly title = computed(() => {
    const { state, isOld, run } = this.daily();
    if (isOld) return 'Your older Daily Run is still open';
    if (run) return 'Your Daily Run is still open';
    return state === 'done' ? 'You have played today' : 'Today with this Pokémon';
  });

  protected readonly rooms = ROOMS;
  protected readonly cap = DAILY_COIN_CAP;
  /** What is different from a free run, and the rules nobody should find out the hard way. */
  protected readonly rules = [
    { icon: 'star', text: tr('Everybody has the same Pokémon, the same rooms and the same foes.') },
    { icon: 'flame', text: tr('Risk level {0}', [DAILY_RISK]), more: tr(RISK_TEXTS[DAILY_RISK]) },
    {
      icon: 'target',
      text: tr('What you have in the Rift Camp does not count here, but every item can turn up.'),
    },
    {
      icon: 'gem',
      text: tr('Every zone you clear brings {0} coins, and winning brings {1} more.', [
        DAILY_COINS.zone,
        DAILY_COINS.won,
      ]),
    },
    {
      icon: 'swords',
      text: tr('You have one try a day. If you end it yourself, it brings no coins.'),
    },
    {
      icon: 'rotate-ccw',
      text: tr(
        'You may leave and go on later. A room then begins anew: the first time for free, the second time with half your HP. The third time the run is over.',
      ),
    },
  ] as const;

  protected readonly picture = spriteUrl;
  protected readonly slugOf = slugOf;

  /** Whether you are asked about the older run, which ends when today's begins. */
  private readonly wanted = signal(false);
  protected readonly asking = computed(
    () => this.wanted() && this.daily().isOld && this.canBegin(),
  );
  /** The second press of a double one lands on whatever lies under the card of the start page. */
  private readonly settling = new Settling();
  protected readonly ready = this.settling.ready;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    host.addEventListener('keydown', ignoreRepeats, true);
    this.settling.watch(host);
    this.settling.begin();
    inject(DestroyRef).onDestroy(() => this.settling.stop());
    effect(() => {
      this.left();
      untracked(() => this.rift.lookAtDay());
    });
    // What the buttons do has changed under the finger, for example at midnight or by another tab.
    let before: string | null = null;
    effect(() => {
      const { hero, state, run } = this.daily();
      const now = `${hero} ${state} ${run?.seed}`;
      if (before !== null && now !== before) untracked(() => this.settling.begin());
      before = now;
    });
  }

  protected begin(): void {
    if (!this.settling.allows()) return;
    this.settling.begin();
    this.sfx.play('tap');
    if (this.daily().isOld) this.wanted.set(true);
    else this.menu.daily.begin();
  }

  protected resume(): void {
    if (!this.settling.allows()) return;
    this.settling.begin();
    this.sfx.play('tap');
    this.menu.daily.resume();
  }

  protected answer(yes: boolean): void {
    this.wanted.set(false);
    this.settling.begin();
    this.sfx.play(yes ? 'tap' : 'back');
    if (yes) this.menu.daily.begin();
  }

  protected leave(): void {
    if (this.settling.allows()) this.menu.close();
  }
}
