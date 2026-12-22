import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  inject,
  viewChild,
} from '@angular/core';
import { RpgService } from '../rpg.service';
import type { Direction, MapDef } from '../../../game/rpg/rpg-types';
import { OwPartyHudComponent } from './party-hud';
import { VOID, drawBall, drawBush, drawCharacter, drawTile } from './tile-renderer';
import { dayGrade } from '../../../game/rpg/time';
import { RpgPadHub } from './gamepad';
import { RUN_STEP_MS, StepTween, fieldHeight, revealField } from './motion';
import { OverlayService } from '../../../core/ui/modal/overlay.service';
import { HapticsService } from '../../../core/haptics/haptics.service';
import { OverworldInput } from './input';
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
 * grid-step movement, plus keyboard (arrows/WASD, Z/Enter interact, Esc menu) and
 * on-screen controls for touch. The render loop only runs while mounted (the shell
 * mounts this component solely during the `overworld` phase).
 */
@Component({
  selector: 'pv-overworld',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, OwPartyHudComponent],
  template: `
    <div class="ow" #wrap>
      <canvas #cv class="ow-canvas" role="img" [attr.aria-label]="'Adventure map' | t"></canvas>

      @if (svc.map(); as m) {
        <div class="ow-loc">{{ m.name | t }}@if (svc.nuzlocke()) { <span class="ow-wx" [attr.title]="'Nuzlocke run' | t">💀</span> }@if (svc.comboHud(); as ch) { <span class="ow-wx" [attr.title]="'Catch combo' | t">🔗 {{ ch }}</span> }</div>
      }
      @if (svc.toast(); as t) {
        <div class="ow-toast" role="status">{{ t }}</div>
      }
      <pv-ow-party-hud />
      <button class="ow-menu" type="button" (click)="svc.openMenu()" [attr.aria-label]="'Menu' | t">☰</button>

      <!-- touch controls -->
      <div class="pad" aria-hidden="true">
        <button class="pad-btn up" (pointerdown)="press('up', $event)" (pointerup)="release('up')" (pointerleave)="release('up')" (pointercancel)="release('up')">▲</button>
        <button class="pad-btn left" (pointerdown)="press('left', $event)" (pointerup)="release('left')" (pointerleave)="release('left')" (pointercancel)="release('left')">◀</button>
        <button class="pad-btn right" (pointerdown)="press('right', $event)" (pointerup)="release('right')" (pointerleave)="release('right')" (pointercancel)="release('right')">▶</button>
        <button class="pad-btn down" (pointerdown)="press('down', $event)" (pointerup)="release('down')" (pointerleave)="release('down')" (pointercancel)="release('down')">▼</button>
      </div>
      <div class="ab" aria-hidden="true">
        <button class="ab-btn r" [class.on]="touchRun()" (pointerdown)="toggleRun($event)" [attr.title]="'Run faster' | t">🏃</button>
        <button class="ab-btn a" (pointerdown)="interact($event)">A</button>
        <button class="ab-btn b" (pointerdown)="input.menu($event)">B</button>
      </div>
    </div>
  `,
  styleUrl: './overworld.scss',
})
export class OverworldComponent implements OnDestroy {
  protected readonly svc = inject(RpgService);
  private readonly haptics = inject(HapticsService);
  private readonly wrap = viewChild.required<ElementRef<HTMLDivElement>>('wrap');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');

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

  // visual (tweened) position; logical position lives in the service.
  private readonly step = new StepTween(REDUCED);
  /** Today's ripeness of the map's berry bushes, re-read only when something changed. */
  private bushes: { x: number; y: number; ripe: boolean }[] = [];
  private bushKey = '';
  private night = '';
  private nightAlpha = 0;
  private clockAt = -1e9;
  private readonly sfx = inject(SfxService);
  protected readonly input = new OverworldInput({
    phase: () => this.svc.phase(),
    interact: () => this.svc.interact(),
    openMenu: () => this.svc.openMenu(),
    fire: (p) => { this.haptics.fire(p); this.sfx.play(p === 'select' ? 'select' : 'tap'); },
    blocked: () => this.overlays.anyOpen(),
  });
  private readonly overlays = inject(OverlayService);
  private readonly padHub = inject(RpgPadHub, { optional: true });
  /** Sticky run toggle for touch players (keyboard holds Shift, gamepad holds X). */
  protected readonly touchRun = this.input.touchRun;

  private readonly onResize = (): void => this.resize();

  constructor() {
    afterNextRender(() => {
      const p = this.svc.player();
      if (p) this.step.place(p.x, p.y);
      if (this.padHub) this.padHub.sink = this.input;
      this.ctx = this.canvas().nativeElement.getContext('2d');
      this.resize();
      revealField(this.wrap().nativeElement);
      window.addEventListener('resize', this.onResize);
      this.input.attach(this.wrap().nativeElement);
      this.loop();
    });
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.onResize);
    this.input.detach();
    if (this.padHub?.sink === this.input) this.padHub.sink = null;
  }

  protected press(dir: Direction, ev?: Event): void { this.input.press(dir, ev); }
  protected release(dir: Direction): void { this.input.release(dir); }
  protected toggleRun(ev?: Event): void { this.input.toggleRun(ev); }
  protected interact(ev?: Event): void { this.input.interact(ev); }

  private resize(): void {
    const el = this.wrap().nativeElement;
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
    this.update();
    this.render();
  };

  private update(): void {
    if (this.step.active) {
      this.step.update(performance.now());
      return;
    }
    // pick a held direction and try to walk (frozen while an overlay is up)
    if (this.svc.phase() !== 'overworld') return;
    const dir = this.input.next();
    if (!dir) return;
    this.svc.face(dir);
    const before = this.svc.player();
    if (!before) return;
    const res = this.svc.commitStep(dir);
    if (res.warped) {
      const np = this.svc.player()!;
      this.step.place(np.x, np.y);
    } else if (res.moved) {
      this.sfx.play('step');
      const np = this.svc.player()!;
      const ms = this.input.isRunning() ? RUN_STEP_MS : STEP_MS;
      this.step.start(before.x, before.y, np.x, np.y, ms, performance.now());
    }
  }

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
    const originX = this.cssW / 2 - (this.step.x + 0.5) * ts;
    const originY = this.cssH / 2 - (this.step.y + 0.5) * ts;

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
