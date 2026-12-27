import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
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
import { spriteUrl } from '../../../core/utils/dex';
import { speciesBase } from '../../../game/rift/data/rift-data';
import { ROOMS } from '../../../game/rift/map';
import { FIRST_PRICE, heroesOf, ownedCount } from '../../../game/rift/perks';
import { shardsOf } from '../../../game/rift/risk';
import { maxHpOf } from '../../../game/rift/run';
import type { RiskLevel } from '../../../game/rift/types';
import { CardMenu } from '../cards/card-menu';
import { CardPage } from '../cards/card-page';
import { AnyFingerDirective } from '../controls/any-finger';
import { RiftHpComponent } from '../controls/hp';
import { RiftOptionsButtonComponent } from '../options/options-button';
import { RiftOptionsService } from '../options/options.service';
import { RiftService, type StartTrouble } from '../rift.service';
import { placeText } from '../run/names';
import { RiftDailyCardComponent } from './daily-card';
import { RiftHeroFaceComponent } from './hero-face';
import { slugOf } from './heroes';
import { RiftRiskComponent } from './risk-picker';

/** An open run comes first; a new one is asked about before it takes its place. */
type View = 'open' | 'ask' | 'choose';

/**
 * Before the first room: nobody is thrown into a fight, whoever needs help can switch it on first,
 * and whoever cannot see the fight hears that before it begins.
 */
@Component({
  selector: 'pv-rift-start',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AnyFingerDirective,
    IconComponent,
    PluralPipe,
    RiftDailyCardComponent,
    RiftHeroFaceComponent,
    RiftHpComponent,
    RiftOptionsButtonComponent,
    RiftRiskComponent,
    SpeciesNamePipe,
    TranslatePipe,
  ],
  // There is no fight yet that the pause menu could tell anything about.
  providers: [{ provide: CardMenu, useValue: null }],
  templateUrl: './start.html',
  styleUrl: './start.scss',
  host: { class: 'cards-page' },
})
export class RiftStartComponent {
  /** Who is chosen when the page opens. */
  readonly hero = input.required<number>();
  /** The address names a run to try out; the one that is saved has nothing to do with it. */
  readonly trial = input(false);
  /** A run is being started. */
  readonly busy = input(false);
  /** Why you are here (again). */
  readonly trouble = input<StartTrouble | null>(null);
  /** Each with the chosen Pokémon: a new run, and one that is not saved. */
  readonly begin = output<number>();
  readonly anyway = output<number>();
  readonly resume = output<number>();
  /** The tutorial, which is offered once before the first run. */
  readonly learn = output<number>();

  protected readonly rift = inject(RiftService);
  private readonly options = inject(RiftOptionsService);
  private readonly sfx = inject(SfxService);
  private readonly router = inject(Router);
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly open = computed(() => (this.trial() ? null : this.rift.open()));
  /** Another run, or the same one further on, was not what you were asked about. */
  protected readonly view = linkedSignal<View>(() => (this.open() ? 'open' : 'choose'));
  protected readonly chosen = linkedSignal(() => this.hero());
  protected readonly page = new CardPage({ news: () => this.view(), heading: this.heading });
  protected readonly may = () => this.page.done();

  /** Nobody has begun a run on this device, or answered yet. */
  protected readonly isNew = computed(() => {
    const { runs, last } = this.rift.meta();
    return !this.trial() && !this.open() && !runs && last === null && !this.options.all().taught;
  });

  /**
   * The way to the camp, once there is something to know about it: not before the first run is over,
   * whatever became of the tutorial.
   */
  protected readonly hasCamp = computed(() => {
    const { runs, shards, camp } = this.rift.meta();
    return !this.trial() && runs + shards + ownedCount(camp) > 0;
  });

  /** Something is in the collector's book. */
  protected readonly hasBook = computed(() => {
    const { runs, seen } = this.rift.meta();
    return !this.trial() && runs + seen.boons.length + seen.foes.length > 0;
  });

  protected readonly rooms = ROOMS;
  /** Whom you may take, the last one first: with eighteen of them you would have to look for it. */
  protected readonly heroes = computed(() => {
    const first = this.hero();
    return [first, ...heroesOf(this.rift.meta().camp).filter((one) => one !== first)];
  });
  /** Nobody has bought anything yet, and now the shards are enough for something. */
  protected readonly firstBuy = computed(() => {
    const { camp, shards } = this.rift.meta();
    return ownedCount(camp) === 0 && shards >= FIRST_PRICE;
  });
  /** The level you chose last, as far as it is open. */
  protected readonly risk = computed(() => {
    const { risk } = this.options.all();
    const most = this.rift.meta().risk;
    return risk > most ? most : risk;
  });
  protected readonly picture = (species: number) => spriteUrl(species);
  protected readonly slugOf = slugOf;
  protected readonly colorOf = (species: number) => typeColorVar(speciesBase(species)!.types[0]!);
  protected readonly maxHp = computed(() => maxHpOf(this.open()!.state));
  /** What the open run has brought so far. */
  protected readonly shards = computed(() => shardsOf(this.open()!.state));
  protected readonly place = computed(() => placeText(this.open()!.state.room));

  /** You may still change your mind, so nothing has to wait after this press. */
  protected choose(species: number): void {
    if (!this.page.ready()) return;
    this.sfx.play('tap');
    this.chosen.set(species);
  }

  /** Kept as an option, so that the next runs begin with it too. */
  protected dare(risk: RiskLevel): void {
    if (!this.page.ready()) return;
    this.sfx.play('tap');
    this.options.set({ risk });
  }

  protected turn(view: View): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.view.set(view);
  }

  /** The question goes away with its buttons, so the focus moves on. */
  protected decline(): void {
    if (!this.page.done()) return;
    this.sfx.play('tap');
    this.heading().nativeElement.focus({ preventScroll: true });
    this.options.set({ taught: true });
  }

  protected go(where: OutputEmitterRef<number>): void {
    if (this.busy() || !this.page.done()) return;
    this.sfx.play('tap');
    where.emit(this.chosen());
  }

  protected leave(): void {
    if (this.page.done()) void this.router.navigateByUrl('/play');
  }
}
