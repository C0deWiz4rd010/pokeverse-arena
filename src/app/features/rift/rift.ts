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
import { kitOf } from '../../game/rift/kit';
import { ROOMS } from '../../game/rift/map';
import { roomReached } from '../../game/rift/bank';
import { heroesOf } from '../../game/rift/perks';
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
import { DeviceWatch } from './controls/device';
import { buttonsOf } from './controls/labels';
import { PadRouter } from './controls/pad-router';
import { Pause } from './controls/pause';
import { RiftPauseComponent } from './controls/pause-dialog';
import { RiftInput } from './controls/rift-input';
import { WordFeed } from './controls/words';
import { keepBookInAddress } from './book/book-place';
import type { Course } from './course';
import { coverPage } from './cover-page';
import { RiftEndComponent } from './end/end';
import { LOAD_CARDS, type CardsPart } from './offer/load-cards';
import { RiftOfferDemoComponent } from './offer/offer-demo';
import { isDemo, openDemo, openTutorial, type RiftAddress } from './open-course';
import { OptionsMenu } from './options/options-menu';
import { RiftOptionsService } from './options/options.service';
import { PageFocus } from './page-focus';
import { RIFT_VIEWS, type Look, type RiftView } from './render/rift-view';
import { RiftBuzz } from './rift-buzz';
import { RiftLoop } from './rift-loop';
import { RiftSound } from './rift-sound';
import { RiftService, type StartTrouble } from './rift.service';
import { BOSS_HINTS, placeText } from './run/names';
import { RiftProgressComponent } from './run/progress';
import { FIRST_HERO, RiftRun, freshState } from './run/rift-run';
import { RunCourse } from './run/run-course';
import { Stage } from './stage';
import { RiftStartComponent } from './start/start';
import { RiftCoachComponent } from './tutorial/coach';
import { RiftLessonCardsComponent } from './tutorial/lesson-cards';

/**
 * `start` comes before the first room, `result` when a run is over; `offer` are the cards without a
 * run around them.
 */
type Phase = 'loading' | 'start' | 'running' | CardsPart | 'unsupported' | 'failed';
/** Over these the collector's book can lie when the address asks for it. */
const COVERABLE: readonly Phase[] = ['start', 'running', 'cards', 'result'];

/**
 * The full-screen page of Rift Hunter. It connects clock, picture, input,
 * pause and run and knows none of their insides: a room is played until its course says that it is
 * over, then come the cards, and they say when the next room is due. `rift.service.ts` saves the run
 * and what stays of it.
 */
@Component({
  selector: 'pv-rift',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    RiftBossBarComponent,
    RiftBossCallComponent,
    RiftCardsComponent,
    RiftCoachComponent,
    RiftControlsComponent,
    RiftEndComponent,
    RiftHudComponent,
    RiftLayerComponent,
    RiftLessonCardsComponent,
    RiftOfferDemoComponent,
    RiftPauseComponent,
    RiftProgressComponent,
    RiftStartComponent,
    RouterLink,
    StateComponent,
    TranslatePipe,
  ],
  providers: [CardMenu, OptionsMenu, RiftService],
  templateUrl: './rift.html',
  styleUrl: './rift.scss',
})
export class RiftComponent implements OnDestroy {
  /** `?seed=`: this very run, to try it out; it is never saved and counts for nothing. */
  readonly seed = input<string>();
  /** `?hero=25`: who is chosen, by dex number; with a seed any of the 18, else only one of yours. */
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
  protected readonly options = inject(RiftOptionsService);
  protected readonly optionsMenu = inject(OptionsMenu);
  /** Everything on the other side of the screen. */
  protected readonly swap = computed(() => this.options.all().swap);
  protected readonly calm = this.options.calm;
  private readonly look = computed(
    (): Look => ({ calm: this.calm(), strong: this.options.all().outlines, swap: this.swap() }),
  );

  protected readonly rift = inject(RiftService);
  /** A run is being started or gone on with. */
  protected readonly busy = signal(false);
  /** Why you are on the start page again. */
  protected readonly trouble = signal<StartTrouble | null>(null);
  /** Whether a reload would bring back all of the run. */
  protected readonly saved = computed(() => !this.rift.isTrial() && !this.rift.isBehind());

  /** What is played, once it is known; none on the start page. */
  protected readonly course = signal<Course | null>(null);
  protected readonly run = computed(() => this.course()?.run ?? null);
  protected readonly buttons = computed(() => {
    const course = this.course();
    return course ? buttonsOf(course.kit) : [];
  });
  /** Said when a room begins, for whoever cannot see it. */
  protected readonly place = computed(() => {
    const room = this.run()?.state().room;
    return room === undefined ? null : placeText(room);
  });

  /** For the pause menu: a run that is over can be neither left nor ended any more. */
  protected readonly openRun = computed(() => {
    const state = this.run()?.state();
    return state && state.phase !== 'end' ? state : null;
  });

  /**
   * Said between two rooms and at the end: how far you are, which the heading there does not say. At the
   * end the same as on the page, because the run does not tell whether its last room was done.
   */
  protected readonly result = computed(() => {
    const isBetween = this.phase() === 'cards' || this.phase() === 'result';
    const state = isBetween ? this.run()?.state() : null;
    if (state?.phase === 'offer') return tr('{0} of {1} rooms done', [state.room + 1, ROOMS]);
    if (state?.phase !== 'end') return null;
    const reached = [roomReached(state), ROOMS, state.kills];
    return tr('Room {0} of {1} reached, {2} foes defeated.', reached);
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

  protected readonly isTrialAddress = computed(() => !!this.seed() && !isDemo(this.address()));
  /** Whom the address names, else the last one, else a good one to begin with. */
  protected readonly startHero = computed(() => {
    const { last, camp } = this.rift.meta();
    const named = Number(this.hero());
    if (this.isTrialAddress() && kitOf(named)) return named;
    const own = heroesOf(camp);
    return [named, last].find((one) => one !== null && own.includes(one)) ?? FIRST_HERO;
  });

  private readonly hub = inject(INPUT_HUB);
  private readonly stopKeys = this.hub.push(this.input);
  private readonly device = new DeviceWatch(
    () => this.phase() !== 'running',
    (mode) => this.input.mode.set(mode),
  );
  private readonly router = new PadRouter(this.hub, {
    menu: () => this.openMenu(),
    goOn: () => this.goOn(),
  });
  private readonly pad = new GamepadPoller((state) => {
    this.device.pad(state);
    this.router.frame(state);
  });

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
  /** You come from another room, from cards or a lost picture: eyes and thumbs need a moment. */
  private counts = false;
  /** The tutorial is asked for instead of a run. */
  private learning = false;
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
      if (this.course()!.over) this.leaveRoom();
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
    // Another tab is further with this run, or has begun another one.
    effect(() => {
      const isNews = this.rift.notice()?.kind === 'synced' && this.rift.notice()?.n;
      if (isNews) untracked(() => this.onSynced());
    });
    // Options that change while a room stands still or runs.
    effect(() => this.stage.setLook(this.look()));
    effect(() => (this.loop.tempo = this.options.help().tempo));
    effect(() => this.input.autoAttack.set(this.course()?.autoAttack ?? this.options.all().auto));
    this.optionsMenu.mode = this.input.mode;
    this.optionsMenu.daily = {
      begin: () => {
        const run = new RiftRun('', freshState(this.rift.daily().hero));
        const agreed = this.rift.agreed();
        void this.launch(() => this.rift.startDaily(agreed), run);
      },
      resume: () => {
        const { run, next } = this.rift.daily();
        const agreed = this.rift.agreed();
        const isRoom = run?.state.phase === 'room' && next !== 'defeat';
        void this.launch(
          async () => ((await this.rift.resumeDaily(agreed)) ? null : 'elsewhere'),
          isRoom ? new RiftRun(run.seed, run.state) : null,
        );
      },
    };
    // A reload can lead back to it, and the forward button even into the middle of a fight.
    keepBookInAddress(
      this.optionsMenu,
      () => COVERABLE.includes(this.phase()),
      () => this.pause.open(),
    );
    this.optionsMenu.tutorial = () => (this.phase() === 'start' ? () => this.learn() : null);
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
    this.device.destroy();
    this.pause.destroy();
    this.loop.destroy();
    this.stage.destroy();
    delete window.riftStats;
    // Whoever leaves the result has read it. A reload comes back to it.
    if (this.phase() === 'result' && !this.rift.isTrial()) void this.rift.putAway();
  }

  /* ---------------------------------------------------- opening what is next */

  /** Shows what is due now: the start page, the cards, the room with its picture, or the result. */
  private async enter(again = false): Promise<void> {
    const waiting = (this.waiting = {});
    const isHere = () => this.waiting === waiting;
    this.phase.set('loading');
    this.stuck.set(false);
    if (!this.stage.now) this.pictureLost.set(false);
    const part = this.partDue();
    try {
      if (part) {
        // Its picture may have gone for good just after it was done. The next room is another one.
        this.loop.stop();
        this.world = null;
        // Behind a boss lies another zone; its picture comes while you read the cards.
        if (part === 'cards') this.prepare(this.course()!);
        await this.loadCards(part);
        if (isHere()) this.phase.set(part);
        return;
      }
      if (!this.stage.now && !this.stage.supported()) return this.giveUp('unsupported');
      if (!this.course()) {
        if (!this.learning && !isDemo(this.address())) return this.showStart();
        const course = await (this.learning ? this.openLesson() : this.openDemo());
        if (!isHere()) return;
        this.course.set(course);
      }
      const course = this.course()!;
      const [view] = await Promise.all([
        this.stage.open(course.zone, course.species),
        this.loadBoss(course),
      ]);
      if (view && isHere()) this.begin(view, course);
    } catch {
      const isLesson = this.learning && !this.course();
      if (isHere()) this.onFailure(part !== null || isLesson, again);
    }
  }

  /** The pages that have a chunk of their own; null = a room, or the start before it. */
  private partDue(): CardsPart | null {
    if (this.offer()) return 'offer';
    if (this.learning) return this.course()?.resting ? 'lesson' : null;
    // Nobody has read the result yet, for example because the page was loaded anew.
    const isOwn = !isDemo(this.address()) && !this.isTrialAddress();
    if (!this.course() && isOwn && this.rift.showUnread()) this.takeRun();
    if (this.run()?.state().phase === 'end') return 'result';
    return this.course()?.resting ? 'cards' : null;
  }

  private openDemo(): Promise<Course> {
    return openDemo(this.address(), this.options.help);
  }

  /** With the words over its room and the pages after it, so that nobody gets stuck there offline. */
  private async openLesson(): Promise<Course> {
    const [course] = await Promise.all([openTutorial(), this.loadCards('lesson')]);
    return course;
  }

  /** From the second room on, so that a boss never waits for its bar; it could be fought without. */
  private async loadBoss({ run }: Course): Promise<void> {
    if (run?.state().room !== 0) await this.loadCards('boss').catch(() => undefined);
  }

  private showStart(): void {
    const open = this.isTrialAddress() ? null : this.rift.open();
    const run = open
      ? new RiftRun(open.seed, open.state)
      : new RiftRun('', freshState(this.startHero()));
    // It comes while you read. For another Pokémon it only has to load that one.
    this.prepare(new RunCourse(run));
    this.phase.set('start');
  }

  /** The picture ahead of time; if it fails, `enter` asks again. */
  private prepare({ zone, species }: Course): void {
    this.stage.prepare(zone, species);
  }

  /** What is played from now on is the run that the service has. */
  private takeRun(): void {
    this.course.set(new RunCourse(this.rift.play()!, this.options.help));
  }

  /**
   * `again`: it has failed before. If cards fail once more although there is a connection, a new
   * version of the app has replaced their chunk, and only a reload brings the new one. A saved run
   * waits on the start page then; for one that would be lost the player decides.
   */
  private onFailure(cards: boolean, again: boolean): void {
    if (!cards) return this.fail();
    const replaced = again && navigator.onLine;
    if (replaced && (!this.run() || this.saved())) return this.loadAnew();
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
    this.stage.close();
    this.toStart();
  }

  /** `trouble`: why nobody asked for it. */
  private toStart(trouble: StartTrouble | null = null): void {
    this.focus.keep();
    this.loop.stop();
    this.pause.clear();
    this.input.reset();
    this.forget();
    this.rift.leaveTrial();
    this.trouble.set(trouble);
    void this.enter();
  }

  private onSynced(): void {
    const run = this.run();
    // Your own result can still be read, and the start page has changed by itself.
    if (!run || this.rift.isTrial() || run.state().phase === 'end') return;
    this.toStart('elsewhere');
  }

  private forget(): void {
    this.world = this.loop.meter = null;
    this.counts = false;
    this.course.set(null);
    this.learning = false;
    this.cardMenu.set(false);
    this.optionsMenu.close();
    delete window.riftStats;
  }

  /** The button that was pressed goes away, so the focus moves to the heading. */
  protected retry(): void {
    this.heading().nativeElement.focus();
    void this.enter(true);
  }

  /* -------------------------------------------------------- runs begin and end */

  /** At the level of risk that was chosen last, or at the one of the run before. */
  protected start(species: number, risk = this.options.all().risk): void {
    if (this.isTrialAddress()) this.tryOut(species, 0);
    else void this.launch(() => this.rift.start(species, risk));
  }

  /** Without saving it. */
  protected tryOut(species: number, risk = this.options.all().risk): void {
    const most = this.rift.meta().risk;
    this.rift.startTrial(species, this.seed() || undefined, risk > most ? most : risk);
    this.setOut();
  }

  protected resume(): void {
    void this.launch(async () => ((await this.rift.resume()) ? null : 'elsewhere'));
  }

  protected learn(): void {
    this.focus.keep();
    this.forget();
    this.trouble.set(null);
    this.learning = true;
    void this.enter();
  }

  /** Finished or skipped: it is not offered again, but the help still has it. */
  protected endLesson(): void {
    this.options.set({ taught: true });
    this.toStart();
  }

  /** The same Pokémon again. If another tab has begun a run by now, you are asked about that first. */
  protected playAgain(): void {
    const { species, risk } = this.run()!.state();
    if (this.rift.isTrial()) this.tryOut(species, risk);
    else if (this.rift.open()) this.toStart('elsewhere');
    else this.start(species, risk);
  }

  protected another(): void {
    if (!this.rift.isTrial()) void this.rift.putAway();
    this.toStart();
  }

  /** You end the run yourself; what it has brought stays yours. */
  protected quit(): void {
    const h = this.world?.h;
    const soFar = h ? { ticks: h[H.tick]!, kills: h[H.kills]! } : {};
    if (!this.run()?.act({ t: 'quit', ...soFar })) return this.toStart('elsewhere');
    this.focus.keep();
    this.loop.stop();
    this.pause.clear();
    this.input.reset();
    this.world = null;
    this.cardMenu.set(false);
    this.optionsMenu.close();
    void this.enter();
  }

  /**
   * `begin` says why there is no run after all. `first`: a run whose room has to be in the picture before
   * `begin` is even asked. The Daily Run has one try and counts how often a room begins, and a room that
   * nobody gets to see must cost neither.
   */
  private async launch(
    begin: () => Promise<StartTrouble | null>,
    first: RiftRun | null = null,
  ): Promise<void> {
    if (this.busy()) return;
    const waiting = (this.waiting = {});
    this.busy.set(true);
    const isReady = !first || (await this.showRoom(new RunCourse(first)));
    const isHere = this.waiting === waiting;
    const trouble = !isReady ? 'picture' : isHere ? await begin() : null;
    this.busy.set(false);
    // The address has changed, or the page is gone.
    if (this.waiting !== waiting) return;
    if (trouble) this.toStart(trouble);
    else this.setOut();
  }

  /** Opens the picture of a room ahead of its run, and says whether it is there. */
  private async showRoom({ zone, species }: Course): Promise<boolean> {
    this.focus.keep();
    this.optionsMenu.close();
    this.phase.set('loading');
    return this.stage.open(zone, species).then(Boolean, () => false);
  }

  /** Into the run that the service has now, in the same picture. */
  private setOut(): void {
    this.focus.keep();
    this.forget();
    this.trouble.set(null);
    this.counts = true;
    this.takeRun();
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
    const run = this.run();
    if (run) this.loadCards('cards').catch(() => undefined);
    // Whoever is past the first room will want it sooner or later.
    if (run && run.state().room > 0) this.loadCards('result').catch(() => undefined);
  }

  private leaveRoom(): void {
    const course = this.course()!;
    this.world = null;
    this.counts = true;
    // Another tab has moved on, so this room does not count any more.
    if (course.run?.state().phase === 'room') return this.toStart('elsewhere');
    if (!course.resting) return this.begin(this.stage.now!, course);
    this.focus.keep();
    this.loop.stop();
    this.input.reset();
    void this.enter();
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
    const isIdle = ['start', 'cards', 'result', 'lesson'].includes(this.phase());
    if (!isIdle) return this.fail();
    this.stage.close();
    // Nothing is left that could come back; the next picture is a new one and not lost.
    this.pictureLost.set(false);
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
