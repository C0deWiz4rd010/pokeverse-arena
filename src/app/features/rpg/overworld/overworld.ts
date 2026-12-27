import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  effect,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { RpgService } from '../rpg.service';
import type { MapDef } from '../../../game/rpg/rpg-types';
import { VOID, drawOp, drawRect, loadSheets, paintScene, type Painted, type Sheets } from './tile-renderer';
import { TILE_PX, type Rect } from './atlas';
import { CHAR_LIFT, charFrameRect } from './char-atlas';
import { lookFor } from '../../../game/rpg/trainer/cast-looks';
import { TrainerArt } from '../ui/trainer-art';
import { gardenPlants, type GardenPlant } from './garden-plants';
import { buildScene } from './map-scene';
import { spentOn } from './scene';
import { plotsOf } from '../../../game/rpg/garden';
import type { ScenePlan } from './plan';
import { ITEM_BALL, LEAFY_PLANT, SPROUT_PLANT, berryCluster, plantFruit } from './props';
import { crittersOf, critterFrame, type CritterState } from './critter-sprites';
import { EMOTES, type EmoteKey } from '../../../game/rpg/cast';
import { themeFor, type Theme } from '../../../game/rpg/regions';
import { mixColor, outdoorGrade } from './grade';
import { fieldHeight, revealField } from './motion';
import { MovementController } from './movement-controller';
import { OverworldHudComponent } from './overworld-hud';
import { blurWithin, injectOverworld } from './renderer-host';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const STEP_MS = 140;

interface Scene {
  /** Map, staging and dirty counter the plan was built from. */
  readonly key: string;
  readonly mapId: string;
  readonly plan: ScenePlan;
  readonly theme: Theme;
  readonly painted: Painted;
  readonly critters: CritterState[];
}

/**
 * Tile-based overworld: a `<canvas>` camera that follows the player in grid steps; keyboard, gamepad and touch come from {@link OverworldInput}.
 * `paused` stops the render loop while another screen covers the map.
 */
@Component({
  selector: 'pv-overworld',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, OverworldHudComponent],
  template: `
    <div class="ow" #wrap>
      <canvas #cv class="ow-canvas" role="img" [attr.aria-label]="'Adventure map' | t"></canvas>
      <pv-ow-hud [controls]="controls" />
    </div>
  `,
  styleUrl: './overworld.scss',
})
export class OverworldComponent implements OnDestroy {
  private readonly svc = inject(RpgService);
  private readonly sfx = inject(SfxService);
  private readonly art = inject(TrainerArt);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  /** Another screen covers the map: no frames, no input, until it comes back. */
  readonly paused = input(false);

  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  /** Screen pixels per art pixel. */
  private zoom = 3;
  private sheets: Sheets | null = null;
  private scene: Scene | null = null;
  private cssW = 0;
  private cssH = 0;
  private emotes = new Map<string, { key: EmoteKey; until: number }>();

  /** Today's ripeness of the map's berry bushes and garden plots, re-read only when something changed. */
  private bushes: { x: number; y: number; ripe: boolean }[] = [];
  private plants: GardenPlant[] = [];
  private bushKey = '';
  private sky = 0xffffff;
  private fire = 0;
  private clockAt = -1e9;
  private readonly overworld = injectOverworld();
  protected readonly controls = this.overworld.input;
  private readonly movement = new MovementController(
    this.overworld.world,
    this.controls,
    { reduced: REDUCED, walkMs: STEP_MS },
    { stepped: () => this.sfx.play('step') },
  );
  private wasPaused = false;
  private ready = false;

  private readonly onResize = (): void => this.resize();

  constructor() {
    effect(() => {
      const paused = this.paused();
      untracked(() => this.setPaused(paused));
    });
    effect(() => {
      const approach = this.svc.approach();
      if (approach) untracked(() => this.emote(approach.npcId, 'alert', approach.alertMs));
    });
    // until the art is in, the field stays dark; a failed load is retried on the next visit
    void loadSheets().then(
      (sheets) => (this.sheets = sheets),
      () => undefined,
    );
    afterNextRender(() => {
      this.movement.snap();
      this.ctx = this.canvas().nativeElement.getContext('2d');
      this.resize();
      revealField(this.wrap().nativeElement);
      window.addEventListener('resize', this.onResize);
      this.controls.attach(this.wrap().nativeElement);
      this.ready = true;
      if (!this.paused()) this.loop();
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.controls.detach();
  }

  /** Pop an emote bubble over an NPC (by id) or the player. */
  emote(who: string, key: EmoteKey, ms: number): void {
    this.emotes.set(who, { key, until: performance.now() + ms });
  }

  private setPaused(paused: boolean): void {
    if (paused === this.wasPaused) return;
    this.wasPaused = paused;
    if (!this.ready) return;
    cancelAnimationFrame(this.raf);
    if (paused) {
      blurWithin(this.element);
      this.controls.clear();
      return;
    }
    // warps, whiteout, slot change: re-read where the game is now
    this.movement.snap();
    this.scene = null;
    this.bushKey = '';
    this.resize();
    revealField(this.wrap().nativeElement);
    this.loop();
  }

  private resize(): void {
    const el = this.wrap().nativeElement;
    if (this.ready && !el.clientWidth) return; // hidden while paused
    const cv = this.canvas().nativeElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.cssW = el.clientWidth;
    this.cssH = fieldHeight(el.clientWidth, window.innerHeight);
    cv.width = Math.round(this.cssW * dpr);
    cv.height = Math.round(this.cssH * dpr);
    cv.style.width = `${this.cssW}px`;
    cv.style.height = `${this.cssH}px`;
    this.zoom = Math.max(2, Math.round(this.cssH / (13 * TILE_PX)));
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.movement.update(performance.now());
    this.render();
  };

  private sceneOf(sheets: Sheets, map: MapDef): Scene {
    const key = `${map.id}:${map.variant ?? ''}:${this.svc.mapDirty()}`;
    if (this.scene?.key !== key) {
      // walking never leaves a map without a warp, but a choice in a dialogue does
      if (this.scene && this.scene.mapId !== map.id) this.movement.snap();
      const plan = buildScene(map, spentOn(map, this.svc.game()));
      this.scene = { key, mapId: map.id, plan, theme: themeFor(map.id), painted: paintScene(sheets, plan), critters: crittersOf(map) };
    }
    return this.scene;
  }

  private render(): void {
    const ctx = this.ctx;
    const map = this.svc.map();
    const player = this.svc.player();
    const sheets = this.sheets;
    if (!ctx || !map || !player) return;

    ctx.fillStyle = VOID;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    if (!sheets) return;
    const scene = this.sceneOf(sheets, map);
    const z = this.zoom;
    const tween = this.movement.tween;
    const originX = Math.round(this.cssW / 2 - (tween.x + 0.5) * TILE_PX * z);
    const originY = Math.round(this.cssH / 2 - (tween.y + 0.5) * TILE_PX * z);

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(originX, originY);
    ctx.scale(z, z);
    const { painted, plan } = scene;
    ctx.drawImage(painted.below, painted.x, painted.y);
    for (const c of scene.critters) {
      const f = critterFrame(c, 0);
      drawRect(ctx, sheets, 'animals', f.rect, f.x - f.rect.w / 2, f.y - f.rect.h);
    }
    this.things(ctx, sheets, map, scene);
    this.walkers(ctx, sheets, map, plan, player.facing);
    ctx.drawImage(painted.above, painted.x, painted.y);
    ctx.restore();
    this.drawShade(ctx, scene, originX, originY);
  }

  /** Ground items not yet picked up, and the berry bushes. */
  private things(ctx: CanvasRenderingContext2D, sheets: Sheets, map: MapDef, scene: Scene): void {
    const flags = this.svc.game()?.flags;
    const prop = (at: { sx: number; sy: number }, x: number, y: number): void =>
      drawRect(ctx, sheets, 'props', { x: at.sx, y: at.sy, w: TILE_PX, h: TILE_PX }, x * TILE_PX, y * TILE_PX);
    for (const it of map.items) if (!flags?.[it.flag]) prop(ITEM_BALL, it.x, it.y);
    this.refreshBushes(map);
    const [col, row] = scene.theme.kind === 'outdoor' ? scene.theme.bush : [1, 10];
    for (const b of this.bushes) {
      drawOp(ctx, sheets, { s: 'nature', sx: col * TILE_PX, sy: row * TILE_PX, w: TILE_PX, h: TILE_PX, x: b.x * TILE_PX, y: b.y * TILE_PX, tint: b.ripe ? undefined : 0x9aa39a });
      if (b.ripe) prop(berryCluster(), b.x, b.y);
    }
    for (const p of this.plants) {
      prop(p.stage === 'sprout' ? SPROUT_PLANT : LEAFY_PLANT, p.x, p.y);
      if (p.stage === 'ripe') prop(plantFruit(p.berry), p.x, p.y);
    }
  }

  /** NPCs and the player, lower rows in front, with grass over their feet and emotes above. */
  private walkers(ctx: CanvasRenderingContext2D, sheets: Sheets, map: MapDef, plan: ScenePlan, facing: 'up' | 'down' | 'left' | 'right'): void {
    const positions = this.svc.npcPos();
    const now = performance.now();
    const all = map.npcs.map((npc) => {
      const at = positions[npc.id] ?? npc;
      return { id: npc.id, look: lookFor(npc.sprite), x: at.x, y: at.y, facing: at.facing };
    });
    const tween = this.movement.tween;
    all.push({ id: 'player', look: this.svc.look(), x: tween.x, y: tween.y, facing });
    all.sort((a, b) => a.y - b.y);
    for (const a of all) {
      const x = Math.round(a.x * TILE_PX), y = Math.round(a.y * TILE_PX);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(x + 8, y + 14.5, 5, 2, 0, 0, Math.PI * 2);
      ctx.fill();
      const rect: Rect = charFrameRect(a.facing, 0);
      ctx.drawImage(this.art.sheet(a.look), rect.x, rect.y, rect.w, rect.h, x, y - CHAR_LIFT, rect.w, rect.h);
      const cover = plan.cover;
      if (cover && map.tiles[Math.round(a.y)]?.[Math.round(a.x)] === 'tallgrass') drawOp(ctx, sheets, cover, x, y + 9);
      const emote = this.emotes.get(a.id);
      if (emote && emote.until > now) {
        const i = Math.max(0, EMOTES.findIndex(([k]) => k === emote.key));
        drawRect(ctx, sheets, 'emotes', { x: i * TILE_PX, y: 0, w: TILE_PX, h: TILE_PX }, x, y - TILE_PX - CHAR_LIFT + 2);
      }
    }
  }

  private refreshBushes(map: MapDef): void {
    const game = this.svc.game();
    // plants grow by the clock, so their stage is part of the key
    const plants = game ? gardenPlants(map, plotsOf(game), Date.now()) : [];
    const key = `${map.id}:${this.svc.mapDirty()}:${plants.map((p) => `${p.x},${p.y},${p.stage},${p.berry}`).join()}`;
    if (key === this.bushKey) return;
    this.bushKey = key;
    this.bushes = (map.forage ?? []).map((f) => ({ x: f.x, y: f.y, ripe: this.svc.canForageAt(f.x, f.y) }));
    this.plants = plants;
  }

  /** The same mood, night, cave gloom and glows the Pixi renderer lays over the scene. */
  private drawShade(ctx: CanvasRenderingContext2D, scene: Scene, originX: number, originY: number): void {
    const { theme } = scene;
    const now = performance.now();
    if (now - this.clockAt > 1000) {
      this.clockAt = now;
      const d = new Date();
      const grade = outdoorGrade(d.getHours() + d.getMinutes() / 60);
      this.sky = grade.color;
      this.fire = grade.fire;
    }
    const multiply = (color: string, alpha: number): void => {
      if (alpha <= 0) return;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
      ctx.restore();
    };
    const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
    if (theme.kind === 'outdoor') {
      if (theme.mood) multiply(hex(theme.mood.color), theme.mood.alpha);
      if (this.sky !== 0xffffff) multiply(hex(this.sky), 1);
    } else if (theme.kind === 'interior') {
      if (this.sky !== 0xffffff) multiply(hex(mixColor(0xffffff, this.sky, 0.2)), 1);
    } else {
      const x = this.cssW / 2, y = this.cssH / 2;
      const r = TILE_PX * this.zoom * 11;
      const fade = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);
      fade.addColorStop(0, 'rgba(6,4,14,0)');
      fade.addColorStop(0.3, 'rgba(6,4,14,0.66)');
      fade.addColorStop(1, 'rgba(6,4,14,0.88)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, this.cssW, this.cssH);
    }
    this.drawLights(ctx, scene, originX, originY);
  }

  private drawLights(ctx: CanvasRenderingContext2D, scene: Scene, originX: number, originY: number): void {
    const night = scene.theme.kind === 'outdoor' ? this.fire : scene.theme.kind === 'interior' ? this.fire * 0.7 : 0;
    const z = this.zoom;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (scene.theme.kind === 'outdoor' && night > 0.05) {
      // a faint light the walker carries, so they stay readable at night
      const x = this.cssW / 2, y = this.cssH / 2, r = TILE_PX * z * 1.6;
      const own = ctx.createRadialGradient(x, y, 0, x, y, r);
      own.addColorStop(0, `rgba(190,200,255,${night * 0.18})`);
      own.addColorStop(1, 'rgba(190,200,255,0)');
      ctx.fillStyle = own;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (const l of scene.plan.lights) {
      const alpha = (l.always ? 0.3 + night * 0.4 : night * (l.power ?? 0.75)) * 0.85;
      if (alpha <= 0.02) continue;
      const x = originX + l.x * z, y = originY + l.y * z, r = l.r * z;
      if (x < -r || y < -r || x > this.cssW + r || y > this.cssH + r) continue;
      const rgb = `${(l.color >> 16) & 255},${(l.color >> 8) & 255},${l.color & 255}`;
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(${rgb},${alpha})`);
      glow.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = glow;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    ctx.restore();
  }
}
