import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RpgService } from '../rpg.service';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { AtlasTextures } from './atlas-textures';
import { MapBuilder } from './map-builder';
import { Actors } from './actors';
import { AmbienceFx } from './ambience-fx';
import { Camera } from './camera';
import { MovementController } from './movement-controller';
import { OverworldHudComponent } from './overworld-hud';
import { blurWithin, injectOverworld } from './renderer-host';
import { HOP_STEP_MS, fieldHeight, revealField } from './motion';
import { REDUCED, clearLayer, type PApplication, type PContainer } from './pixi-types';

const STEP_MS = 150;
/** Phones / small laptops: render at 1x and keep effects lean. */
const lowEnd = (): boolean => {
  const n = navigator as Navigator & { deviceMemory?: number };
  return (n.hardwareConcurrency ?? 8) <= 4 || (n.deviceMemory ?? 8) <= 4;
};

/** The scene of one WebGL application, built once per mounted overworld. */
interface Scene {
  readonly textures: AtlasTextures;
  readonly world: PContainer;
  readonly entities: PContainer;
  readonly map: MapBuilder;
  readonly actors: Actors;
  readonly fx: AmbienceFx;
}

/**
 * High-end PixiJS (WebGL) overworld on the CC0 **Ninja Adventure** art pack:
 * auto-tiled paths and room walls, tree canopies that overlap the walkway,
 * seeded grass variants and lily ponds, animated water & tall grass, a follow
 * camera and characters with real 4-direction walk cycles. Movement/warps/
 * interaction stay in {@link RpgService}. Falls back to the canvas renderer (chosen by the
 * shell) when WebGL or motion is unavailable. It stays mounted while battle and menus are
 * open: `paused` stops the ticker, and resuming re-reads where the game is now.
 */
@Component({
  selector: 'pv-pixi-overworld',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, OverworldHudComponent],
  template: `
    <div class="ow" #host>
      <div class="ow-mount" #mount role="img" [attr.aria-label]="'Adventure map' | t"></div>
      <pv-ow-hud [controls]="controls" [banner]="banner()" />
    </div>
  `,
  styleUrl: './overworld.scss',
})
export class PixiOverworldComponent implements OnDestroy {
  private readonly svc = inject(RpgService);
  private readonly sfx = inject(SfxService);
  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly mount = viewChild.required<ElementRef<HTMLDivElement>>('mount');
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** Another screen covers the map: no frames, no input, until it comes back. */
  readonly paused = input(false);
  /** The WebGL scene could not be built (context or art missing): the shell swaps in the canvas. */
  readonly failed = output<void>();

  private app: PApplication | null = null;
  private scene: Scene | null = null;
  private destroyed = false;
  /** Save slot and map the scene shows, and the map's dirty counter at that time. */
  private builtKey = '';
  private builtMapId = '';
  private builtRipe = '';
  private seenGame: unknown = null;
  private readonly camera = new Camera();
  private readonly overworld = injectOverworld();
  protected readonly controls = this.overworld.input;
  private readonly movement = new MovementController(
    this.overworld.world,
    this.controls,
    { reduced: REDUCED, walkMs: STEP_MS, hopMs: HOP_STEP_MS },
    {
      turned: (dir) => this.scene?.actors.turnPlayer(dir),
      stepped: (from, to, hopped) => {
        this.sfx.play('step');
        const fx = this.scene?.fx;
        fx?.dust(from.x, from.y);
        if (hopped) fx?.dust(to.x, to.y);
        if (this.svc.map()?.tiles[to.y]?.[to.x] === 'tallgrass') fx?.leaves(to.x, to.y);
      },
    },
  );
  private frame = 0;

  private ro: ResizeObserver | null = null;
  private io: IntersectionObserver | null = null;
  private onScreen = true;
  private ctxLost = false;
  private wasPaused = false;
  private readonly onVisibility = (): void => this.syncRun();
  private readonly onCtxLost = (e: Event): void => { e.preventDefault(); this.ctxLost = true; this.syncRun(); };
  private readonly onCtxRestored = (): void => { this.ctxLost = false; this.syncRun(); };

  constructor() {
    effect(() => {
      const paused = this.paused();
      untracked(() => this.setPaused(paused));
    });
    afterNextRender(() => void this.init());
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.controls.detach();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.ro?.disconnect();
    this.io?.disconnect();
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    const app = this.app;
    const scene = this.scene;
    this.app = null;
    this.scene = null;
    app?.canvas.removeEventListener('webglcontextlost', this.onCtxLost);
    app?.canvas.removeEventListener('webglcontextrestored', this.onCtxRestored);
    if (app) this.release(app);
    scene?.fx.destroy();
    scene?.textures.destroy();
  }

  /** Destroy an application and hand its GL context back: browsers cap the live ones. */
  private release(app: PApplication): void {
    const gl = (app.renderer as unknown as { gl?: WebGLRenderingContext }).gl;
    app.destroy(true, { children: true, texture: false });
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /* ------------------------------------------------------- pause / resume */

  private syncRun(): void {
    const t = this.app?.ticker;
    if (!t) return;
    const run = !this.paused() && !document.hidden && this.onScreen && !this.ctxLost;
    if (run && !t.started) t.start();
    else if (!run && t.started) t.stop();
  }

  private setPaused(paused: boolean): void {
    if (paused === this.wasPaused) return;
    this.wasPaused = paused;
    if (paused) {
      blurWithin(this.element);
      this.controls.clear();
      this.syncRun();
      return;
    }
    this.resume();
  }

  /** Back on screen: the game may have warped, healed, changed look or map meanwhile. */
  private resume(): void {
    const scene = this.scene;
    if (scene && this.app) {
      this.resize();
      this.movement.snap();
      const map = this.svc.map();
      if (map && (this.staleKey() !== this.builtKey || this.ripeKey() !== this.builtRipe)) this.rebuildMap();
      scene.actors.updateNpcs(this.svc.npcPos(), 1);
      const facing = this.svc.player()?.facing;
      if (facing) scene.actors.turnPlayer(facing);
      this.tick(1);
      if (!this.ctxLost) this.app.render();
      revealField(this.host().nativeElement);
    }
    this.syncRun();
  }

  /* ------------------------------------------------------------- setup */

  private async init(): Promise<void> {
    this.movement.snap();
    try {
      await import('pixi.js/unsafe-eval'); // CSP-safe shader sync (no 'unsafe-eval' in the policy)
      const PIXI = await import('pixi.js');
      if (this.destroyed) return;
      const app = new PIXI.Application();
      const host = this.host().nativeElement;
      await app.init({
        width: host.clientWidth || 640,
        height: fieldHeight(host.clientWidth || 640, window.innerHeight),
        background: '#05060f',
        antialias: false,
        roundPixels: true,
        // crisp on retina, but a phone's 3x panel would shade 9x the pixels for no visible gain
        resolution: lowEnd() ? 1 : Math.min(window.devicePixelRatio || 1, 2),
        autoDensity: true,
      });
      if (this.destroyed) { this.release(app); return; }
      this.app = app;
      this.mount().nativeElement.appendChild(app.canvas);

      const textures = new AtlasTextures(PIXI);
      await textures.load();
      if (this.destroyed) return;

      const world = new PIXI.Container();
      const tiles = new PIXI.Container();
      const particles = new PIXI.Container();
      const entities = new PIXI.Container();
      const canopy = new PIXI.Container();
      // canopy sits above entities so players walk behind treetops
      world.addChild(tiles, particles, entities, canopy);
      app.stage.addChild(world);
      this.scene = {
        textures,
        world,
        entities,
        map: new MapBuilder(PIXI, textures, tiles, canopy, entities),
        actors: new Actors(PIXI, textures, entities),
        fx: new AmbienceFx(PIXI, app, world, particles),
      };

      this.controls.attach(host);
      if (this.paused()) this.controls.clear();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(host);
      // sleep while paused, the tab is hidden, the map is scrolled out of view or the GPU context is gone
      document.addEventListener('visibilitychange', this.onVisibility);
      this.io = new IntersectionObserver((e) => { this.onScreen = e[e.length - 1]?.isIntersecting ?? true; this.syncRun(); });
      this.io.observe(host);
      app.canvas.addEventListener('webglcontextlost', this.onCtxLost);
      app.canvas.addEventListener('webglcontextrestored', this.onCtxRestored);

      this.resize();
      revealField(host);
      this.rebuildMap();
      app.ticker.add((t) => this.tick(t.deltaTime));
      this.syncRun();
    } catch {
      // no WebGL after all, or a tileset failed to load
      if (!this.destroyed) this.failed.emit();
    }
  }

  private staleKey(): string {
    return `${this.svc.slot()}:${this.svc.map()?.id}:${this.svc.mapDirty()}`;
  }

  /** Which berry bushes are ripe: a new day changes it without touching the dirty counter. */
  private ripeKey(): string {
    return (this.svc.map()?.forage ?? []).map((f) => (this.svc.canForageAt(f.x, f.y) ? 1 : 0)).join('');
  }

  private rebuildMap(): void {
    const map = this.svc.map();
    const scene = this.scene;
    const player = this.svc.player();
    if (!map || !scene || !player) return;
    if (map.id !== this.builtMapId) this.showBanner(map.name);
    this.builtMapId = map.id;
    this.builtKey = this.staleKey();
    this.builtRipe = this.ripeKey();
    this.seenGame = this.svc.game();
    clearLayer(scene.entities);
    scene.map.build(map, this.svc.game()?.flags ?? {}, (x, y) => this.svc.canForageAt(x, y));
    scene.actors.spawn(map, this.svc.npcPos(), this.svc.appearance(), this.movement.tween, player.facing);
    scene.fx.setMap(map);
  }

  /* ------------------------------------------------------------- loop */

  screenShake(mag = 5, ms = 240): void {
    this.camera.shake(mag, ms, performance.now());
  }

  /** One frame; `delta` in 60 fps frames. */
  private tick(delta: number): void {
    const app = this.app;
    const scene = this.scene;
    if (!app || !scene) return;
    // capped, so a tab-switch never teleports things
    const dt = Math.min(delta, 3);
    scene.fx.watchFps(delta);
    if (this.svc.map() && this.staleKey() !== this.builtKey) {
      this.movement.snap();
      this.rebuildMap();
    }
    const game = this.svc.game();
    if (game !== this.seenGame) {
      this.seenGame = game;
      scene.map.removePicked(game?.flags ?? {});
    }
    this.frame += dt;
    scene.actors.setFrame(this.frame);
    const tween = this.movement.tween;
    // live-swap the player's look when customization changes
    scene.actors.setLook(this.svc.appearance(), tween.active);
    this.movement.update(performance.now());
    scene.actors.updatePlayer(tween);
    scene.map.animate(this.frame);
    scene.fx.update(dt, this.frame);
    scene.actors.updateNpcs(this.svc.npcPos(), REDUCED ? 1 : 1 - Math.pow(1 - 0.18, dt));

    const w = app.renderer.width / app.renderer.resolution;
    const h = app.renderer.height / app.renderer.resolution;
    const cam = this.camera.follow(tween.x, tween.y, w, h, performance.now());
    scene.world.scale.set(this.camera.zoom);
    scene.world.position.set(cam.x, cam.y);
    scene.map.cull(cam.view);
  }

  protected readonly banner = signal('');
  private bannerTimer: ReturnType<typeof setTimeout> | null = null;

  private showBanner(name: string): void {
    this.banner.set(name);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    this.bannerTimer = setTimeout(() => this.banner.set(''), 2400);
  }

  private lastW = 0;
  private lastH = 0;
  private resize(): void {
    if (!this.app) return;
    const w = this.host().nativeElement.clientWidth;
    if (!w) return; // hidden while paused: keep the size, resume measures again
    const h = fieldHeight(w, window.innerHeight);
    if (w === this.lastW && h === this.lastH) return;
    this.lastW = w; this.lastH = h;
    this.app.renderer.resize(w, h);
    this.camera.fit(h);
    this.scene?.fx.resize();
  }
}
