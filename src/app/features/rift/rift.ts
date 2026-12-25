import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { INPUT_HUB } from '../../core/input/input-hub';
import { StateComponent } from '../../core/ui/state/state';
import { HeavyAssetPolicy, readDeviceHints } from '../../core/update/heavy-assets';
import type { RoomSpec } from '../../game/rift/types';
import { AREA_CAP, SHOT_CAP, type World } from '../../game/rift/world';
import { coverPage } from './cover-page';
import { demoSpecies, demoType, demoWorld } from './demo';
import { DemoAttacks } from './demo-attacks';
import { DemoKeys } from './demo-keys';
import { FrameStats } from './frame-stats';
import { Patience } from './patience';
import { RIFT_VIEWS, type RiftView } from './render/rift-view';
import { RiftLoop } from './rift-loop';

/** The crowd the engine is built for, and a handful for looking around. */
const PROBE_FOES = 80;
const DEMO_FOES = 8;
/** Browsers give a lost picture back within a moment, or not at all. */
const PICTURE_BACK_MS = 5000;

type Phase = 'loading' | 'running' | 'unsupported' | 'failed';

/**
 * The full-screen page of Rift Hunter. So far it shows a room to judge picture and speed by: no
 * game yet, and no menu leads here. The page connects clock, picture and input and knows none of
 * their insides.
 */
@Component({
  selector: 'pv-rift',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, StateComponent, TranslatePipe],
  templateUrl: './rift.html',
  styleUrl: './rift.scss',
})
export class RiftComponent implements OnDestroy {
  /** `?probe=1`: a full crowd and measured frames, for `tools/perf-rift.mjs`. */
  readonly probe = input<string>();
  /** `?zone=0` to `2`: which of the three looks the room gets. */
  readonly zone = input<string>();

  private readonly views = inject(RIFT_VIEWS);
  private readonly lean = inject(HeavyAssetPolicy).lean();
  private readonly field = viewChild.required<ElementRef<HTMLElement>>('field');
  private readonly heading = viewChild.required<ElementRef<HTMLElement>>('heading');
  private readonly leave = viewChild<ElementRef<HTMLElement>>('leave');

  protected readonly phase = signal<Phase>('loading');
  protected readonly paused = signal(false);
  /** The GPU took the picture away and has not given it back. */
  protected readonly pictureLost = signal(false);

  private readonly keys = new DemoKeys();
  private readonly stopKeys = inject(INPUT_HUB).push(this.keys);
  private attacks: DemoAttacks | null = null;
  /** Outlives a lost picture, so that the room goes on where it stopped. */
  private world: World | null = null;
  private view: RiftView | null = null;
  private uncover: (() => void) | null = null;
  private readonly loop = new RiftLoop({
    input: () => this.keys.read(),
    ticked: (w) => this.attacks?.tick(w),
    draw: (w, alpha) => this.view?.draw(w, alpha),
    held: (held) => this.paused.set(held),
  });
  private readonly patience = new Patience(PICTURE_BACK_MS, () => this.fail());

  constructor() {
    afterNextRender(() => {
      this.uncover = coverPage();
      void this.open();
    });
  }

  ngOnDestroy(): void {
    // The app gets its bars back first, whatever happens to the picture.
    this.uncover?.();
    this.stopKeys();
    this.loop.destroy();
    this.patience.destroy();
    this.closeView();
    delete window.riftStats;
  }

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
      await view.load(zone, demoSpecies(zone));
      // Left while it was loading.
      if (this.view === view) this.begin(view, zone);
    } catch {
      if (this.view === view) this.fail();
    }
  }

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

  /**
   * Shows why there is no game. The link in the corner goes away then: a focus on it, or one that
   * was nowhere, moves to the heading, so that the next Tab reaches the way on.
   */
  private giveUp(phase: Phase): void {
    const { activeElement } = document;
    if (activeElement === document.body || activeElement === this.leave()?.nativeElement)
      this.heading().nativeElement.focus();
    this.phase.set(phase);
  }

  private begin(view: RiftView, zone: RoomSpec['zone']): void {
    this.world ??= this.newWorld(zone);
    view.setRoom(this.world.room);
    this.phase.set('running');
    // Until now an old world stood still for want of a picture; the new one may be lost already.
    this.loop.hold('context', this.pictureLost());
    this.loop.start(this.world);
  }

  private newWorld(zone: RoomSpec['zone']): World {
    const probe = this.probe() === '1';
    this.attacks = probe
      ? new DemoAttacks(AREA_CAP, SHOT_CAP, 0)
      : new DemoAttacks(DEMO_FOES / 2, DEMO_FOES / 2, 60);
    if (probe) this.loop.meter = window.riftStats = new FrameStats();
    return demoWorld(zone, probe ? PROBE_FOES : DEMO_FOES);
  }

  private closeView(): void {
    this.view?.destroy();
    this.view = null;
    // A picture that is gone cannot get its context back.
    this.patience.wait(false);
  }

  private zoneNumber(): RoomSpec['zone'] {
    const zone = this.zone();
    return zone === '1' ? 1 : zone === '2' ? 2 : 0;
  }
}
