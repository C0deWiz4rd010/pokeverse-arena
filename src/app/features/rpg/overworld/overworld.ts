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
import { VOID, drawBall, drawBush, drawCharacter, drawTile } from './tile-renderer';
import { dayGrade } from '../../../game/rpg/time';
import { fieldHeight, revealField } from './motion';
import { MovementController } from './movement-controller';
import { OverworldHudComponent } from './overworld-hud';
import { blurWithin, injectOverworld } from './renderer-host';
import { SfxService } from '../../../core/audio/sfx.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Player look → [body, cap] colours for the shape-drawn fallback renderer. */
const LOOK_COLORS: Record<string, readonly [string, string]> = {
  boy: ['#6ce0ff', '#c5524a'],
  girl: ['#ff8fb8', '#e23b6b'],
  clerk: ['#8de0a8', '#3f9d5a'],
  leader: ['#ffcf6b', '#c46bff'],
  prof: ['#eef2ff', '#8a8fa8'],
  nurse: ['#ffd1e0', '#ff5d73'],
  oldman: ['#c9a27e', '#d8d8e0'],
};
const STEP_MS = 140;

/**
 * Tile-based overworld: a `<canvas>` camera that follows the player with smooth
 * grid-step movement; keyboard, gamepad and touch come from {@link OverworldInput}.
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
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  /** Another screen covers the map: no frames, no input, until it comes back. */
  readonly paused = input(false);

  private ctx: CanvasRenderingContext2D | null = null;
  private raf = 0;
  private ts = 32;
  /** Offscreen cache of the map's static tiles (rebuilt on map/zoom change). */
  private tileCache: HTMLCanvasElement | null = null;
  private cacheMapId = '';
  private cacheTs = 0;
  private waterTiles: { x: number; y: number }[] = [];
  private cssW = 0;
  private cssH = 0;
  private frame = 0;

  /** Today's ripeness of the map's berry bushes, re-read only when something changed. */
  private bushes: { x: number; y: number; ripe: boolean }[] = [];
  private bushKey = '';
  private night = '';
  private nightAlpha = 0;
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
    this.cacheMapId = '';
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
    this.ts = Math.max(26, Math.floor(this.cssW / 13));
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;
    }
  }

  private loop = (): void => {
    this.raf = requestAnimationFrame(this.loop);
    this.frame++;
    this.movement.update(performance.now());
    this.render();
  };

  /** Rasterise every static tile once; water animates live over the blit. */
  private buildTileCache(map: MapDef, ts: number): void {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(map.width * ts * dpr));
    cv.height = Math.max(1, Math.round(map.height * ts * dpr));
    const cctx = cv.getContext('2d');
    if (!cctx) return;
    cctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.waterTiles = [];
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const kind = map.tiles[ty]![tx]!;
        if (kind === 'water') this.waterTiles.push({ x: tx, y: ty });
        drawTile(cctx, kind, tx * ts, ty * ts, ts, 0);
      }
    }
    this.tileCache = cv;
    this.cacheMapId = map.id;
    this.cacheTs = ts;
  }

  private render(): void {
    const ctx = this.ctx;
    const map = this.svc.map();
    const player = this.svc.player();
    if (!ctx || !map || !player) return;

    const ts = this.ts;
    const originX = this.cssW / 2 - (this.movement.tween.x + 0.5) * ts;
    const originY = this.cssH / 2 - (this.movement.tween.y + 0.5) * ts;

    ctx.fillStyle = VOID;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    // Static tiles come from a per-map offscreen cache; only water re-renders
    // each frame (its shimmer animates), so big maps cost one blit + entities.
    if (this.cacheMapId !== map.id || this.cacheTs !== ts) this.buildTileCache(map, ts);
    if (this.tileCache) {
      ctx.drawImage(this.tileCache, 0, 0, this.tileCache.width, this.tileCache.height, originX, originY, map.width * ts, map.height * ts);
    }
    for (const w of this.waterTiles) {
      drawTile(ctx, 'water', originX + w.x * ts, originY + w.y * ts, ts, this.frame);
    }

    // Ground items not yet picked up.
    const flags = this.svc.game()?.flags;
    for (const it of map.items) {
      if (flags?.[it.flag]) continue;
      drawBall(ctx, originX + it.x * ts, originY + it.y * ts, ts);
    }
    this.refreshBushes(map);
    for (const b of this.bushes) drawBush(ctx, originX + b.x * ts, originY + b.y * ts, ts, b.ripe);

    // NPCs at their runtime tiles (wanderers move; statics mirror the map def).
    const npcPositions = this.svc.npcPos();
    for (const npc of map.npcs) {
      const at = npcPositions[npc.id] ?? npc;
      const [body, cap] = LOOK_COLORS[npc.sprite] ?? LOOK_COLORS['boy']!;
      drawCharacter(ctx, originX + at.x * ts, originY + at.y * ts, ts, at.facing, body, cap);
    }

    // player at camera centre
    const [body, cap] = LOOK_COLORS[this.svc.appearance()] ?? LOOK_COLORS['boy']!;
    drawCharacter(ctx, this.cssW / 2 - ts / 2, this.cssH / 2 - ts / 2, ts, player.facing, body, cap);
    this.drawDayNight(ctx);
  }

  private refreshBushes(map: MapDef): void {
    const key = `${map.id}:${this.svc.mapDirty()}`;
    if (key === this.bushKey) return;
    this.bushKey = key;
    this.bushes = (map.forage ?? []).map((f) => ({ x: f.x, y: f.y, ripe: this.svc.canForageAt(f.x, f.y) }));
  }

  /** The same multiply grade the Pixi renderer lays over the scene. */
  private drawDayNight(ctx: CanvasRenderingContext2D): void {
    const now = performance.now();
    if (now - this.clockAt > 1000) {
      this.clockAt = now;
      const d = new Date();
      const grade = dayGrade(d.getHours() + d.getMinutes() / 60);
      this.night = `#${grade.color.toString(16).padStart(6, '0')}`;
      this.nightAlpha = grade.alpha;
    }
    if (this.nightAlpha <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = this.nightAlpha;
    ctx.fillStyle = this.night;
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.restore();
  }
}
