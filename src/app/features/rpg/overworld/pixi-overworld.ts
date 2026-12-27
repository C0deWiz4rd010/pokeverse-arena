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
import { gardenPlants, type GardenPlant } from './garden-plants';
import { buildScene } from './map-scene';
import { spentOn } from './scene';
import { plotsOf } from '../../../game/rpg/garden';
import { crittersOf, critterFrame, type CritterState } from './critter-sprites';
import { themeFor } from '../../../game/rpg/regions';
import type { EmoteKey } from '../../../game/rpg/cast';
import { AmbienceFx } from './ambience-fx';
import { Camera } from './camera';
import { MovementController } from './movement-controller';
import { OverworldHudComponent } from './overworld-hud';
import { blurWithin, injectOverworld } from './renderer-host';
import { HOP_STEP_MS, fieldHeight, revealField } from './motion';
import { REDUCED, clearLayer, type PApplication, type PContainer, type PSprite, type Pixi } from './pixi-types';
import { TrainerArt } from '../ui/trainer-art';

const STEP_MS = 150;
const IDLE_AFTER_MS = 600;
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
  readonly PIXI: Pixi;
}

interface CritterSprite {
  readonly state: CritterState;
  readonly s: PSprite;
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
  private readonly art = inject(TrainerArt);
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
  private ripeCheckedAt = 0;
  private seenGame: unknown = null;
  private critters: CritterSprite[] = [];
  /** Where the camera looks, trailing the walker a little. */
  private focus: { x: number; y: number } | null = null;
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
  /** When the walker, a trainer or the camera last moved: a still scene runs at half rate. */
  private movedAt = 0;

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
    effect(() => {
      // a trainer has spotted the walker: the bubble pops before they come over
      const approach = this.svc.approach();
      if (approach) untracked(() => this.emote(approach.npcId, 'alert', approach.alertMs));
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

  /** Pop an emote bubble over an NPC (by id) or the player. */
  emote(who: string, key: EmoteKey, ms: number): void {
    this.scene?.actors.emote(who, key, ms);
  }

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
      this.focus = null;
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
      const ground = new PIXI.Container();
      const decor = new PIXI.Container();
      const particles = new PIXI.Container();
      const entities = new PIXI.Container();
      const over = new PIXI.Container();
      decor.sortableChildren = over.sortableChildren = entities.sortableChildren = true;
      // crowns and roofs sit above the entities, so walkers pass behind them
      world.addChild(ground, decor, particles, entities, over);
      app.stage.addChild(world);
      this.scene = {
        textures,
        world,
        entities,
        PIXI,
        map: new MapBuilder(PIXI, textures, ground, decor, over, entities),
        actors: new Actors(PIXI, textures, entities, this.art),
        fx: new AmbienceFx(PIXI, app, particles),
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
    const map = this.svc.map();
    return `${this.svc.slot()}:${map?.id}:${map?.variant ?? ''}:${this.svc.mapDirty()}`;
  }

  /** What grows: a new day or the clock changes it without touching the dirty counter. */
  private ripeKey(): string {
    const bushes = (this.svc.map()?.forage ?? []).map((f) => (this.svc.canForageAt(f.x, f.y) ? 1 : 0)).join('');
    return `${bushes}:${this.plants().map((p) => `${p.x},${p.y},${p.stage},${p.berry}`).join()}`;
  }

  private plants(): GardenPlant[] {
    const map = this.svc.map();
    const game = this.svc.game();
    return map && game ? gardenPlants(map, plotsOf(game), Date.now()) : [];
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
    this.focus = null;
    clearLayer(scene.entities);
    const plan = buildScene(map, spentOn(map, this.svc.game()));
    const theme = themeFor(map.id);
    scene.map.build(map, plan, theme, this.svc.game()?.flags ?? {}, (x, y) => this.svc.canForageAt(x, y), this.plants());
    scene.actors.spawn(map, plan.cover, this.svc.npcPos(), this.svc.look(), this.movement.tween, player.facing);
    this.critters = crittersOf(map).map((state) => {
      const s = new scene.PIXI.Sprite();
      s.anchor.set(0.5, 1);
      scene.entities.addChild(s);
      return { state, s };
    });
    this.moveCritters(performance.now());
    scene.fx.setMap(map, theme, plan.lights);
  }

  private moveCritters(now: number): void {
    const scene = this.scene;
    if (!scene) return;
    for (const c of this.critters) {
      const f = critterFrame(c.state, REDUCED ? 0 : now / 1000);
      c.s.texture = scene.textures.cut('animals', f.rect);
      c.s.position.set(f.x, f.y - f.lift);
      c.s.scale.x = f.right ? -1 : 1;
      c.s.zIndex = f.y - 8;
    }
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
    // only a frame at full rate says something about the device
    if (!app.ticker.maxFPS) scene.fx.watchFps(delta);
    // a plot can ripen while the player stands beside it: looked at once a second
    let ripened = false;
    if (this.svc.map()?.plots && performance.now() - this.ripeCheckedAt > 1000) {
      this.ripeCheckedAt = performance.now();
      ripened = this.ripeKey() !== this.builtRipe;
    }
    if (this.svc.map() && (ripened || this.staleKey() !== this.builtKey)) {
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
    scene.actors.setLook(this.svc.look());
    const now = performance.now();
    this.movement.update(now);
    scene.actors.updatePlayer(tween, this.controls.isRunning());
    scene.map.animate(this.frame);
    scene.actors.updateNpcs(this.svc.npcPos(), REDUCED ? 1 : 1 - Math.pow(1 - 0.18, dt));
    this.moveCritters(now);

    const w = app.screen.width;
    const h = app.screen.height;
    // the camera trails softly; a warp or a jump of more than two tiles cuts straight there
    const focus = this.focus;
    if (REDUCED || !focus || Math.abs(focus.x - tween.x) + Math.abs(focus.y - tween.y) > 2.5) {
      this.focus = { x: tween.x, y: tween.y };
    } else {
      const k = 1 - Math.pow(1 - 0.22, dt);
      focus.x += (tween.x - focus.x) * k;
      focus.y += (tween.y - focus.y) * k;
    }
    const cam = this.camera.follow(this.focus!.x, this.focus!.y, w, h, now);
    const settling = !!this.focus && Math.abs(this.focus.x - tween.x) + Math.abs(this.focus.y - tween.y) > 0.02;
    if (tween.active || settling || this.svc.approach()) this.movedAt = now;
    // standing around needs only the ambience, which looks the same at 30 frames a second
    app.ticker.maxFPS = now - this.movedAt < IDLE_AFTER_MS ? 0 : 30;
    scene.world.scale.set(this.camera.zoom);
    scene.world.position.set(cam.x, cam.y);
    scene.map.cull(cam.view);
    const zoom = this.camera.zoom;
    scene.fx.update(dt, this.frame, {
      x: cam.x,
      y: cam.y,
      zoom,
      playerX: cam.x + (tween.x + 0.5) * 16 * zoom,
      playerY: cam.y + (tween.y + 0.5) * 16 * zoom,
    });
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
