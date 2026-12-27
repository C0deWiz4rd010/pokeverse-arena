import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  ViewContainerRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SfxService } from '../../core/audio/sfx.service';
import { tr } from '../../core/i18n/i18n-params';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { GamepadPoller } from '../../core/input/gamepad';
import { INPUT_HUB } from '../../core/input/input-hub';
import { IconComponent } from '../../core/ui/icon/icon';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { StateComponent } from '../../core/ui/state/state';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { UpdateService } from '../../core/update/update.service';
import { ROOMS, ROOMS_PER_ZONE } from '../../game/rift/map';
import { zoneOf } from '../../game/rift/rooms';
import { H, type World } from '../../game/rift/world';
import { RiftBossBarComponent } from './boss-bar';
import { RiftBossCallComponent } from './boss-call';
import { BossFeed } from './boss-feed';
import { CardMenu } from './cards/card-menu';
import { RiftLayerComponent } from './cards/layer';
import { RiftCardsComponent } from './cards/run-cards';
import { RiftControlsComponent } from './controls/controls';
import { RiftHudComponent } from './controls/hud';
import { HudFeed } from './controls/hud-state';
import { buttonsOf } from './controls/labels';
import { PadRouter } from './controls/pad-router';
import { Pause } from './controls/pause';
import { RiftPauseComponent } from './controls/pause-dialog';
import { RiftInput } from './controls/rift-input';
import { WordFeed } from './controls/words';
import type { Course } from './course';
import { coverPage } from './cover-page';
import { LOAD_CARDS } from './offer/load-cards';
import { RiftOfferDemoComponent } from './offer/offer-demo';
import { openCourse, type RiftAddress } from './open-course';
import { OptionsMenu } from './options/options-menu';
import { RiftOptionsService } from './options/options.service';
import { PageFocus } from './page-focus';
import { RIFT_VIEWS, type Look, type RiftView } from './render/rift-view';
import { RiftBuzz } from './rift-buzz';
import { RiftLoop } from './rift-loop';
import { RiftSound } from './rift-sound';
import { BOSS_HINTS, ZONE_NAMES } from './run/names';
import { RiftProgressComponent } from './run/progress';
import { Stage } from './stage';
import { RiftStartComponent } from './start/start';

/** `start` comes before the first room; `offer` are the cards without a run around them. */
type Phase = 'loading' | 'start' | 'running' | 'cards' | 'offer' | 'unsupported' | 'failed';

/**
 * The full-screen page of Rift Hunter; no menu leads here yet. It connects clock, picture, input,
 * pause and run and knows none of their insides: a room is played until its course says that it is
 * over, then come the cards, and they say when the next room is due.
 */
@Component({
  selector: 'pv-rift',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    RiftBossBarComponent,
    RiftBossCallComponent,
    RiftCardsComponent,
    RiftControlsComponent,
    RiftHudComponent,
    RiftLayerComponent,
    RiftOfferDemoComponent,
    RiftPauseComponent,
    RiftProgressComponent,
    RiftStartComponent,
    RouterLink,
    StateComponent,
    TranslatePipe,
  ],
  providers: [CardMenu, OptionsMenu],
  templateUrl: './rift.html',
  styleUrl: './rift.scss',
})
export class RiftComponent implements OnDestroy {
  /** `?seed=`: the same run again, instead of a new one. */
  readonly seed = input<string>();
  /** `?hero=25`: which of the 18 Pokémon you are, by dex number. */
  readonly hero = input<string>();
  /** These four ask for a demo instead of a run, see `demo-course.ts`. */
  readonly probe = input<string>();
  readonly zone = input<string>();
  readonly boons = input<string>();
  readonly items = input<string>();
  /** `?offer=boss`: the cards after a fight without a run; any word gives other ones. */
  readonly offer = input<string>();

  private readonly overlays = inject(OverlayService);
  private readonly loadCards = inject(LOAD_CARDS);
  private readonly updates = inject(UpdateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly focus = new PageFocus(this.heading);
  /** Where the options go. */
  private readonly over = viewChild.required('over', { read: ViewContainerRef });

  protected readonly phase = signal<Phase>('loading');
  /** The GPU took the picture away and has not given it back. */
  protected readonly pictureLost = signal(false);
  /** The cards failed more than once in a run, and nothing but a reload may bring them. */
  protected readonly stuck = signal(false);
  private readonly options = inject(RiftOptionsService);
  protected readonly optionsMenu = inject(OptionsMenu);
  /** Everything on the other side of the screen. */
  protected readonly swap = computed(() => this.options.all().swap);
  protected readonly calm = this.options.calm;
  private readonly look = computed(
    (): Look => ({ calm: this.calm(), strong: this.options.all().outlines, swap: this.swap() }),
  );

  /** What is played, once it is known. */
  private readonly course = signal<Course | null>(null);
  protected readonly run = computed(() => this.course()?.run ?? null);
  protected readonly buttons = computed(() => {
    const course = this.course();
    return course ? buttonsOf(course.kit) : [];
  });
  /** Said when a room begins, for whoever cannot see it. */
  protected readonly place = computed(() => {
    const room = this.run()?.state().room;
    if (room === undefined) return null;
    const zone = tr(ZONE_NAMES[zoneOf(room)]);
    return tr('{0}, room {1} of {2}', [zone, (room % ROOMS_PER_ZONE) + 1, ROOMS_PER_ZONE]);
  });

  /** Said between two rooms and at the end: how far you are, which the heading there does not say. */
  protected readonly result = computed(() => {
    const state = this.phase() === 'cards' ? this.run()?.state() : null;
    if (state?.phase === 'offer') return tr('{0} of {1} rooms done', [state.room + 1, ROOMS]);
    if (state?.phase !== 'end') return null;
    const done = state.room + (state.won ? 1 : 0);
    return tr('{0} of {1} rooms done, {2} foes defeated.', [done, ROOMS, state.kills]);
  });

  protected readonly pause = new Pause({
    live: () => this.phase() === 'running',
    seen: () => !this.pictureLost(),
    hold: (on) => this.hold(on),
  });
  /** The same menu over the cards, where nothing has to stand still. */
  protected readonly cardMenu = inject(CardMenu).open;
  protected readonly input = new RiftInput({
    live: () => this.phase() === 'running',
    pause: () => this.pause.open(),
  });
  protected readonly hud = new HudFeed();
  protected readonly words = new WordFeed();
  protected readonly boss = new BossFeed();
  protected readonly bossHint = computed(() => {
    const id = this.boss.hint();
    return id && BOSS_HINTS[id][1];
  });
  /** The bar of the boss needs its place at the top, so other things make room for it. */
  protected readonly bossRoom = signal(false);
  private readonly sound = new RiftSound(inject(SfxService));
  private readonly buzz = new RiftBuzz(this.options.buzz);

  private readonly address = computed(
    (): RiftAddress => ({
      seed: this.seed(),
      hero: this.hero(),
      probe: this.probe(),
      zone: this.zone(),
      boons: this.boons(),
      items: this.items(),
    }),
  );

  private readonly hub = inject(INPUT_HUB);
  private readonly stopKeys = this.hub.push(this.input);
  private readonly pad = new GamepadPoller(
    new PadRouter(this.hub, { menu: () => this.openMenu(), goOn: () => this.goOn() }).frame,
  );

  private readonly stage = new Stage(
    inject(RIFT_VIEWS),
    inject(HeavyAssetPolicy).lean(),
    this.look(),
    {
      field: () => this.field().nativeElement,
      lost: (lost) => this.onLost(lost),
      gone: () => this.onGone(),
    },
  );
  /** Outlives a lost picture, so that the room goes on where it stopped. */
  private world: World | null = null;
  /** What the page waits for; anything else that opens or closes it ends the wait. */
  private waiting: object | null = null;
  /** You have pressed "Start"; a run that follows in the same place needs no second press. */
  private started = false;
  /** You come from another room, from cards or a lost picture: eyes and thumbs need a moment. */
  private counts = false;
  private uncover: (() => void) | null = null;
  private readonly loop = new RiftLoop({
    input: () => this.input.read(this.world!.h[H.alive]! > 0),
    ticked: (w) => {
      this.course()!.ticked(w);
      this.hud.ticked(w);
      this.words.ticked(w);
      this.boss.ticked(w);
      this.stage.now?.ticked(w);
      this.sound.ticked(w);
      this.buzz.ticked(w);
    },
    draw: (w, alpha) => {
      if (this.course()!.over) this.leaveRoom(w);
      else this.stage.now?.draw(w, alpha);
    },
  });

  constructor() {
    afterNextRender(() => {
      this.uncover = coverPage();
      this.pad.start();
      void this.enter();
    });
    // The page stays when only the address changes, but what runs would not fit it any more.
    effect(() => {
      this.address();
      this.offer();
      if (this.uncover) untracked(() => this.restart());
    });
    // Options that change while a room stands still or runs.
    effect(() => this.stage.setLook(this.look()));
    effect(() => (this.loop.tempo = this.options.help().tempo));
    effect(() => this.input.autoAttack.set(this.course()?.autoAttack ?? this.options.all().auto));
    this.optionsMenu.mode = this.input.mode;
    // By hand: `NgComponentOutlet` would come into the first bundle of the app.
    effect(() => {
      const page = this.optionsMenu.page();
      const over = this.over();
      untracked(() => {
        over.clear();
        if (page) over.createComponent(page);
      });
    });
    // The search and other dialogs of the app take the keys away, and nobody can fight without.
    // Counted and not only asked for: the search can open in the moment in which the menu closes.
    effect(() => {
      const open = this.overlays.depth();
      untracked(() => this.pause.cover(open > this.ownDialogs().length));
    });
  }

  ngOnDestroy(): void {
    // The app gets its bars back first, whatever happens to the picture.
    this.uncover?.();
    this.waiting = null;
    this.stopKeys();
    this.pad.stop();
    this.pause.destroy();
    this.loop.destroy();
    this.stage.destroy();
    delete window.riftStats;
  }

  /* ---------------------------------------------------- opening what is next */

  /** Shows what is due now: the cards, or the room with its picture. */
  private async enter(again = false): Promise<void> {
    const waiting = (this.waiting = {});
    const isHere = () => this.waiting === waiting;
    this.phase.set('loading');
    this.stuck.set(false);
    if (!this.stage.now) this.pictureLost.set(false);
    const cards = this.offer() ? 'offer' : this.course()?.resting ? 'cards' : null;
    try {
      if (cards) {
        await this.loadCards(cards === 'offer');
        if (isHere()) this.phase.set(cards);
        return;
      }
      if (!this.stage.now && !this.stage.supported()) return this.giveUp('unsupported');
      const course = this.course() ?? (await openCourse(this.address(), this.options.help));
      if (!isHere()) return;
      this.course.set(course);
      if (course.run && !this.started) {
        // The picture comes while you read; if it fails, `enter` asks again.
        this.stage.prepare(course.zone, course.species);
        this.phase.set('start');
        return;
      }
      const view = await this.stage.open(course.zone, course.species);
      if (view && isHere()) this.begin(view, course);
    } catch {
      if (isHere()) this.onFailure(cards !== null, again);
    }
  }

  /**
   * `again`: it has failed before. If cards fail once more although there is a connection, a new
   * version of the app has replaced their chunk, and only a reload brings the new one. It would end a
   * run, which lives in memory only (until D-7), so there the player decides.
   */
  private onFailure(cards: boolean, again: boolean): void {
    if (!cards) return this.fail();
    const replaced = again && navigator.onLine;
    if (replaced && !this.run()) return this.loadAnew();
    this.stuck.set(replaced);
    this.giveUp('failed');
  }

  protected loadAnew(): void {
    void this.updates.reloadIntoNewest();
  }

  /** From the beginning, with what the address says now. */
  private restart(): void {
    // These cards follow their word by themselves, and have taken the focus already.
    if (this.phase() === 'offer' && this.offer()) return;
    this.focus.keep();
    this.loop.stop();
    this.stage.close();
    this.pause.clear();
    this.input.reset();
    this.started = false;
    this.forget();
    void this.enter();
  }

  private forget(): void {
    this.world = this.loop.meter = null;
    this.counts = false;
    this.course.set(null);
    this.cardMenu.set(false);
    this.optionsMenu.close();
    delete window.riftStats;
  }

  /** The button that was pressed goes away, so the focus moves to the heading. */
  protected retry(): void {
    this.heading().nativeElement.focus();
    void this.enter(true);
  }

  protected start(): void {
    this.focus.keep();
    this.optionsMenu.close();
    this.started = true;
    this.counts = true;
    void this.enter();
  }

  /** Another run in the same picture. */
  protected playAgain(): void {
    this.focus.keep();
    this.forget();
    this.counts = true;
    void this.enter();
  }

  /* --------------------------------------------------------------- the rooms */

  private begin(view: RiftView, course: Course): void {
    const world = (this.world ??= course.next());
    view.setRoom(world.room);
    this.hud.look(world);
    this.words.clear();
    this.boss.enter(world);
    this.bossRoom.set(world.room.kind === 'boss');
    this.loop.meter = course.meter ?? null;
    this.focus.keep();
    this.phase.set('running');
    // Until now an old world stood still for want of a picture; the new one may be lost already.
    this.loop.hold('context', this.pictureLost());
    // The countdown holds the clock before its first picture, and would show the old room.
    view.draw(world, 1);
    this.loop.start(world);
    // Whoever is not looking finds the menu, not a fight that has begun without them.
    if (this.pause.away) this.pause.open();
    else if (this.overlays.anyOpen()) this.pause.cover(true);
    else if (this.counts) this.pause.goOn();
    this.counts = false;
    // While you fight, so that nobody waits for the cards. If it fails, `enter` asks again.
    if (this.run()) this.loadCards(false).catch(() => undefined);
  }

  private leaveRoom(world: World): void {
    const course = this.course()!;
    course.leave(world);
    this.world = null;
    this.counts = true;
    if (!course.resting) return this.begin(this.stage.now!, course);
    this.focus.keep();
    this.loop.stop();
    this.input.reset();
    void this.enter();
    // Behind a boss lies another zone; its picture comes while you read the cards.
    if (this.run()!.state().phase !== 'end') this.stage.prepare(course.zone, course.species);
  }

  /** The cards have nothing more to ask. */
  protected nextRoom(): void {
    this.focus.keep();
    void this.enter();
  }

  /* ------------------------------------------------------------------ pause */

  /** What was held before a pause is not held after it, and a press of the countdown is no attack. */
  private hold(on: boolean): void {
    if (on && this.pause.state() !== 'count') this.input.reset();
    else this.input.settle();
    this.loop.hold('pause', on);
  }

  protected goOn(): void {
    // Out of the options you come back to where they were opened.
    const wasOpen = this.optionsMenu.page() !== null;
    // If they are still being fetched, nobody wants them in the middle of the fight.
    this.optionsMenu.close();
    if (wasOpen) return;
    // Over the cards the focus goes back to where it was, and no countdown is needed.
    if (this.cardMenu()) return this.cardMenu.set(false);
    this.pause.goOn();
    this.focus.toHeading();
  }

  private openMenu(): HTMLElement | null {
    const own = this.ownDialogs();
    return own.length > 0 && this.overlays.depth() === own.length ? own.at(-1)! : null;
  }

  /** The pause menu and, over it or over cards, the options. */
  private ownDialogs(): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>('[role="dialog"]')];
  }

  /* ------------------------------------------------------- a picture is lost */

  /** The room waits for its picture; after a while the page offers to build a new one. */
  private onLost(lost: boolean): void {
    this.pictureLost.set(lost);
    this.loop.hold('context', lost);
    // In the middle of a fight nobody is ready when it comes back: a countdown waits for it.
    if (lost && this.pause.state() === 'off') this.pause.goOn();
    else this.pause.recount();
  }

  /** Before the first room and while you choose cards nobody misses it: the next room opens a new one. */
  private onGone(): void {
    if (this.phase() === 'start' || this.phase() === 'cards') this.stage.close();
    else this.fail();
  }

  private fail(): void {
    // A room that goes on in a new picture is as new to the eyes as the next one.
    this.counts ||= this.world !== null;
    this.stage.close();
    this.giveUp('failed');
  }

  /** Shows why there is no game. */
  private giveUp(phase: Phase): void {
    this.focus.keep();
    this.phase.set(phase);
    this.pause.clear();
    this.optionsMenu.close();
  }
}
