import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnDestroy,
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
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { GamepadPoller } from '../../core/input/gamepad';
import { INPUT_HUB } from '../../core/input/input-hub';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { StateComponent } from '../../core/ui/state/state';
import { HeavyAssetPolicy, readDeviceHints } from '../../core/update/heavy-assets';
import type { RoomSpec } from '../../game/rift/types';
import { AREA_CAP, H, SHOT_CAP, type World } from '../../game/rift/world';
import { RiftControlsComponent } from './controls/controls';
import { RiftHudComponent } from './controls/hud';
import { HudFeed } from './controls/hud-state';
import { buttonsOf } from './controls/labels';
import { PadRouter } from './controls/pad-router';
import { Pause } from './controls/pause';
import { RiftPauseComponent } from './controls/pause-dialog';
import { RiftInput } from './controls/rift-input';
import { coverPage } from './cover-page';
import { demoFight, demoHero, demoOver, demoSpecies, demoType, demoWorld } from './demo';
import { DemoAttacks } from './demo-attacks';
import { FrameStats } from './frame-stats';
import { Patience } from './patience';
import { RIFT_VIEWS, type RiftView } from './render/rift-view';
import { RiftLoop } from './rift-loop';

/** The crowd the engine is built for. */
const PROBE_FOES = 80;
/** Browsers give a lost picture back within a moment, or not at all. */
const PICTURE_BACK_MS = 5000;

type Phase = 'loading' | 'running' | 'unsupported' | 'failed';

/**
 * The full-screen page of Rift Hunter. So far it repeats one small fight to try the controls with,
 * and no menu leads here. The page connects clock, picture, input and pause and knows none of
 * their insides.
 */
@Component({
  selector: 'pv-rift',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RiftControlsComponent,
    RiftHudComponent,
    RiftPauseComponent,
    RouterLink,
    StateComponent,
    TranslatePipe,
  ],
  templateUrl: './rift.html',
  styleUrl: './rift.scss',
})
export class RiftComponent implements OnDestroy {
  /** `?probe=1`: a full crowd and measured frames, for `tools/perf-rift.mjs`. */
  readonly probe = input<string>();
  /** `?zone=0` to `2`: which of the three looks the room gets. */
  readonly zone = input<string>();
  /** `?hero=25`: which of the 18 Pokémon you are, by dex number. */
  readonly hero = input<string>();

  private readonly views = inject(RIFT_VIEWS);
  private readonly lean = inject(HeavyAssetPolicy).lean();
  private readonly overlays = inject(OverlayService);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');

  protected readonly phase = signal<Phase>('loading');
  /** The GPU took the picture away and has not given it back. */
  protected readonly pictureLost = signal(false);
  /** Everything on the other side of the screen; its switch comes with the options (D-8). */
  protected readonly swap = signal(false);

  protected readonly pause = new Pause({
    live: () => this.phase() === 'running',
    hold: (on) => this.hold(on),
  });
  protected readonly input = new RiftInput({
    live: () => this.phase() === 'running',
    pause: () => this.pause.open(),
  });
  protected readonly hud = new HudFeed();
  private readonly spec = computed(() => demoHero(Number(this.hero())));
  protected readonly buttons = computed(() => buttonsOf(this.spec()));

  private readonly hub = inject(INPUT_HUB);
  private readonly stopKeys = this.hub.push(this.input);
  private readonly pad = new GamepadPoller(
    new PadRouter(this.hub, { menu: () => this.openMenu(), goOn: () => this.goOn() }).frame,
  );

  private attacks: DemoAttacks | null = null;
  /** Outlives a lost picture, so that the room goes on where it stopped. */
  private world: World | null = null;
  private view: RiftView | null = null;
  private uncover: (() => void) | null = null;
  private readonly loop = new RiftLoop({
    input: () => this.input.read(this.world!.h[H.alive]! > 0),
    ticked: (w) => {
      this.attacks?.tick(w);
      this.hud.ticked(w);
    },
    draw: (w, alpha) => {
      if (!this.attacks && demoOver(w)) this.fightAgain();
      else this.view?.draw(w, alpha);
    },
  });
  private readonly patience = new Patience(PICTURE_BACK_MS, () => this.fail());

  constructor() {
    afterNextRender(() => {
      this.uncover = coverPage();
      this.pad.start();
      void this.open();
    });
    // The search and other dialogs of the app take the keys away, and nobody can fight without.
    // Counted and not only asked for: the search can open in the moment in which the menu closes.
    effect(() => {
      const open = this.overlays.depth();
      untracked(() => this.pause.cover(open > (this.menuElement() ? 1 : 0)));
    });
  }

  ngOnDestroy(): void {
    // The app gets its bars back first, whatever happens to the picture.
    this.uncover?.();
    this.stopKeys();
    this.pad.stop();
    this.pause.destroy();
    this.loop.destroy();
    this.patience.destroy();
    this.closeView();
    delete window.riftStats;
  }

  /* ------------------------------------------------------ opening the room */

  /** The button that was pressed goes away, so the focus moves to the heading. */
  protected retry(): void {
    this.heading().nativeElement.focus();
    void this.open();
  }

  private async open(): Promise<void> {
    if (!this.views.supported()) {
      this.giveUp('unsupported');
      return;
    }
    this.phase.set('loading');
    this.pictureLost.set(false);
    const view = this.views.create({
      typeOf: demoType,
      lean: this.lean,
      calm: !!readDeviceHints().reducedMotion,
      lost: (lost) => this.onLost(lost),
    });
    this.view = view;
    const zone = this.zoneNumber();
    try {
      await view.mount(this.field().nativeElement);
      await view.load(zone, demoSpecies(zone, this.spec().species));
      // Left while it was loading.
      if (this.view === view) this.begin(view);
    } catch {
      if (this.view === view) this.fail();
    }
  }

  private begin(view: RiftView): void {
    const world = (this.world ??= this.newWorld());
    view.setRoom(world.room);
    this.hud.look(world);
    this.keepFocus();
    this.phase.set('running');
    // Until now an old world stood still for want of a picture; the new one may be lost already.
    this.loop.hold('context', this.pictureLost());
    this.loop.start(world);
    // Whoever is not looking finds the menu, not a fight that has begun without them.
    if (this.pause.away) this.pause.open();
    else if (this.overlays.anyOpen()) this.pause.cover(true);
  }

  private newWorld(): World {
    const zone = this.zoneNumber();
    if (this.probe() !== '1') return demoFight(zone, this.spec());
    this.attacks = new DemoAttacks(AREA_CAP, SHOT_CAP, 0);
    this.loop.meter = window.riftStats = new FrameStats();
    // The crowd has to stay.
    this.input.autoAttack.set(false);
    return demoWorld(zone, PROBE_FOES, this.spec());
  }

  /** There is no run yet that would lead anywhere else. */
  private fightAgain(): void {
    const world = (this.world = this.newWorld());
    this.view?.setRoom(world.room);
    this.hud.look(world);
    this.loop.start(world);
    this.pause.goOn();
  }

  private zoneNumber(): RoomSpec['zone'] {
    const zone = this.zone();
    return zone === '1' ? 1 : zone === '2' ? 2 : 0;
  }

  /* ------------------------------------------------------------------ pause */

  /** What was held before a pause is not held after it, and a press of the countdown is no attack. */
  private hold(on: boolean): void {
    if (on && this.pause.state() !== 'count') this.input.reset();
    else this.input.settle();
    this.loop.hold('pause', on);
  }

  protected goOn(): void {
    this.pause.goOn();
    this.toHeading();
  }

  private openMenu(): HTMLElement | null {
    if (this.pause.state() !== 'menu' || this.overlays.depth() !== 1) return null;
    return this.menuElement();
  }

  private menuElement(): HTMLElement | null {
    return this.host.querySelector<HTMLElement>('[role="dialog"]');
  }

  /* ------------------------------------------------------- a picture is lost */

  /** The room waits for its picture; after a while the page offers to build a new one. */
  private onLost(lost: boolean): void {
    this.pictureLost.set(lost);
    this.loop.hold('context', lost);
    this.patience.wait(lost);
  }

  private fail(): void {
    this.closeView();
    this.giveUp('failed');
  }

  /** Shows why there is no game. */
  private giveUp(phase: Phase): void {
    this.keepFocus();
    this.phase.set(phase);
    this.pause.clear();
  }

  private closeView(): void {
    this.view?.destroy();
    this.view = null;
    // A picture that is gone cannot get its context back.
    this.patience.wait(false);
  }

  /* ------------------------------------------------------------------ focus */

  /**
   * Before a control of this page goes away: a focus on it, or one that was nowhere, moves to the
   * heading, so that the next Tab reaches the way on. Any other place keeps it.
   */
  private keepFocus(): void {
    const { activeElement } = document;
    if (activeElement === document.body || this.host.contains(activeElement)) this.toHeading();
  }

  /**
   * The heading stands for the game: with the focus on the pause button, the space bar would open
   * the menu again instead of rolling away. After the next picture, because a menu that is still
   * open lets nothing else have the focus.
   */
  private toHeading(): void {
    afterNextRender(() => this.heading().nativeElement.focus({ preventScroll: true }), {
      injector: this.injector,
    });
  }
}
