import { TILE_PX } from './atlas';
import type { Theme } from '../../../game/rpg/regions';
import type { Light } from './plan';
import { mixColor, outdoorGrade } from './grade';
import type { MapDef, WeatherKind } from '../../../game/rpg/rpg-types';
import { REDUCED, clearLayer, type Pixi, type PApplication, type PContainer, type PSprite, type PGraphics, type PTexture } from './pixi-types';

/** Where the camera put the world, and the walker, on screen. */
export interface Lens {
  readonly x: number;
  readonly y: number;
  readonly zoom: number;
  readonly playerX: number;
  readonly playerY: number;
}

/** Upper bound on live dust/leaf particles. */
const MAX_PARTICLES = 120;

/**
 * Everything that is mood rather than map: day/night, weather, petals, fireflies, the dust and
 * leaf particles, and the switch that drops the optional effects on a slow device. With reduced
 * motion none of the screen-space effects are built.
 */
export class AmbienceFx {
  private fx: PContainer | null = null; // screen-space overlays (vignette/light/night/ambient)
  private ambientLayer: PContainer | null = null; // fireflies
  private vignette: PSprite | null = null;
  private nightTint: PGraphics | null = null;
  private parts: { node: PContainer; vx: number; vy: number; life: number; max: number; grav: number }[] = [];
  private readonly ambient: { s: PSprite; vx: number; vy: number; ph: number }[] = [];
  private weatherLayer: PContainer | null = null;
  private weatherTint: PGraphics | null = null;
  private weather: WeatherKind | null = null;
  private rain: { g: PSprite; vy: number; vx: number }[] = [];
  private snow: { s: PSprite; vy: number; ph: number }[] = [];
  private petalLayer: PContainer | null = null;
  private petals: { g: PSprite; vx: number; vy: number; ph: number }[] = [];
  /** Window, lantern and crystal glows, in map pixels, above the night tint. */
  private lights: PContainer | null = null;
  private glows: { s: PSprite; always: boolean; power: number; ph: number }[] = [];
  /** A faint light the walker carries, so they stay readable at night. */
  private carried: PSprite | null = null;
  private moodTint: PGraphics | null = null;
  private darkness: PSprite | null = null;
  private theme: Theme | null = null;
  private night = 0;
  /** Frame-rate independent step: 1 = one 60 fps frame. */
  private dt = 1;
  private frame = 0;
  private slowFor = 0;
  private lowQuality = false;

  constructor(
    private readonly PIXI: Pixi,
    private readonly app: PApplication,
    private readonly particlesLayer: PContainer, // world-space particles
  ) {
    if (!REDUCED) {
      this.buildOverlays();
    }
  }

  private width(): number { return this.app.screen.width; }
  private height(): number { return this.app.screen.height; }

  /** Weather, petals, mist, darkness and lights belong to the map: rebuild them with it. */
  setMap(map: MapDef, theme: Theme, lights: readonly Light[]): void {
    this.theme = theme;
    this.buildWeather(map.weather);
    this.buildPetals(map);
    this.buildLights(lights);
    this.layoutMood();
    if (this.darkness) this.darkness.visible = theme.kind === 'cave';
  }

  /** One frame: `dt` in 60 fps frames, `frame` the scene's animation clock. */
  update(dt: number, frame: number, lens: Lens): void {
    this.dt = dt;
    this.frame = frame;
    this.updateParticles();
    this.updateDayNight();
    this.updateAmbient();
    this.updateWeather();
    this.updatePetals();
    this.updateLights(lens);
  }

  /** Sustained slow frames switch the pretty-but-optional effects off. */
  watchFps(delta: number): void {
    if (this.lowQuality || REDUCED) return;
    this.slowFor = delta > 1.6 ? this.slowFor + delta : Math.max(0, this.slowFor - 1);
    if (this.slowFor > 240) this.degrade();
  }

  private degrade(): void {
    this.lowQuality = true;
    if (this.ambientLayer) this.ambientLayer.visible = false;
    if (this.petalLayer) this.petalLayer.visible = false;
    const r = this.app.renderer;
    if (r.resolution > 1) { r.resize(r.screen.width, r.screen.height, 1); this.resize(); }
  }

  /** Free what the application's own teardown does not reach. */
  destroy(): void {
    for (const t of this.radialCache.values()) t.destroy(true);
    this.radialCache.clear();
    for (const s of this.partPool.splice(0)) s.destroy();
  }

  private readonly radialCache = new Map<string, PTexture>();
  private radial(size: number, inner: string, outer: string, from = 0): PTexture {
    const key = `${size}|${inner}|${outer}|${from}`;
    const hit = this.radialCache.get(key);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grd.addColorStop(from, inner);
    grd.addColorStop(1, outer);
    g.fillStyle = grd;
    g.fillRect(0, 0, size, size);
    const tex = this.PIXI.Texture.from(c);
    this.radialCache.set(key, tex);
    return tex;
  }

  /** Screen-space overlays: night tint, weather tint, vignette, fireflies. */
  private buildOverlays(): void {
    const pixi = this.PIXI;
    this.fx = new pixi.Container();
    this.fx.eventMode = 'none';
    this.nightTint = new pixi.Graphics();
    this.nightTint.blendMode = 'multiply';
    // only the far corners darken
    this.vignette = new pixi.Sprite(this.radial(256, 'rgba(0,0,0,0)', 'rgba(0,0,0,1)', 0.62));
    this.vignette.alpha = 0.18;
    this.ambientLayer = new pixi.Container();
    this.weatherTint = new pixi.Graphics();
    this.weatherTint.blendMode = 'screen';
    this.weatherTint.alpha = 0;
    this.weatherLayer = new pixi.Container();
    this.weatherLayer.eventMode = 'none';
    this.moodTint = new pixi.Graphics();
    this.moodTint.blendMode = 'multiply';
    this.darkness = new pixi.Sprite(this.cavern());
    this.darkness.anchor.set(0.5);
    this.darkness.visible = false;
    this.lights = new pixi.Container();
    this.lights.eventMode = 'none';
    this.carried = new pixi.Sprite(this.radial(64, 'rgba(190,200,255,0.8)', 'rgba(190,200,255,0)'));
    this.carried.anchor.set(0.5);
    this.carried.blendMode = 'add';
    this.carried.visible = false;
    this.fx.addChild(this.moodTint, this.nightTint, this.darkness, this.carried, this.lights, this.weatherTint, this.vignette, this.ambientLayer, this.weatherLayer);
    this.app.stage.addChild(this.fx);
    // ambient firefly/pollen pool
    for (let i = 0; i < 14; i++) {
      const s = new pixi.Sprite(this.radial(16, 'rgba(255,245,180,0.9)', 'rgba(255,245,180,0)'));
      s.anchor.set(0.5);
      s.width = s.height = 4 + Math.random() * 4;
      s.blendMode = 'add';
      s.alpha = 0;
      this.ambientLayer.addChild(s);
      this.ambient.push({ s, vx: (Math.random() - 0.5) * 0.3, vy: (Math.random() - 0.5) * 0.3, ph: Math.random() * 6.28 });
    }
    this.resize();
  }

  /** Re-fit every full-screen overlay after the renderer changed size. */
  resize(): void {
    if (!this.vignette || !this.nightTint) return;
    const w = this.width(), h = this.height();
    this.vignette.width = w; this.vignette.height = h;
    this.nightTint.clear().rect(0, 0, w, h).fill(0xffffff);
    for (const a of this.ambient) { if (a.s.x === 0 && a.s.y === 0) { a.s.x = Math.random() * w; a.s.y = Math.random() * h; } }
    this.layoutWeather();
    this.layoutMood();
    this.darkness!.width = this.darkness!.height = Math.max(w, h) * 2.2;
  }

  /** Cave gloom with a hole around the walker. */
  private cavern(): PTexture {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d')!;
    const fade = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    fade.addColorStop(0, 'rgba(6,4,14,0)');
    fade.addColorStop(0.1, 'rgba(6,4,14,0.08)');
    fade.addColorStop(0.34, 'rgba(6,4,14,0.66)');
    fade.addColorStop(1, 'rgba(6,4,14,0.88)');
    g.fillStyle = fade;
    g.fillRect(0, 0, 512, 512);
    const tex = this.PIXI.Texture.from(c);
    this.radialCache.set('cavern', tex);
    return tex;
  }

  private layoutMood(): void {
    if (!this.moodTint) return;
    this.moodTint.clear();
    const mood = this.theme?.kind === 'outdoor' ? this.theme.mood : undefined;
    if (mood) this.moodTint.rect(0, 0, this.width(), this.height()).fill({ color: mood.color, alpha: mood.alpha });
  }

  private buildLights(lights: readonly Light[]): void {
    if (!this.lights) return;
    clearLayer(this.lights);
    this.glows = lights.map((l, i) => {
      const s = new this.PIXI.Sprite(this.radial(64, 'rgba(255,255,255,0.85)', 'rgba(255,255,255,0)'));
      s.anchor.set(0.5);
      s.position.set(l.x, l.y);
      s.width = s.height = l.r * 2;
      s.tint = l.color;
      s.blendMode = 'add';
      s.alpha = 0;
      this.lights!.addChild(s);
      return { s, always: !!l.always, power: l.power ?? 0.75, ph: i * 1.7 };
    });
  }

  private updateLights(lens: Lens): void {
    if (this.darkness?.visible) this.darkness.position.set(lens.playerX, lens.playerY);
    if (!this.lights) return;
    const carried = this.carried!;
    carried.visible = this.theme?.kind === 'outdoor' && this.night > 0.05;
    if (carried.visible) {
      carried.position.set(lens.playerX, lens.playerY);
      carried.width = carried.height = TILE_PX * lens.zoom * 3.2;
      carried.alpha = this.night * 0.22;
    }
    this.lights.position.set(lens.x, lens.y);
    this.lights.scale.set(lens.zoom);
    for (const g of this.glows) {
      const base = g.always ? 0.3 + this.night * 0.4 : this.night * g.power;
      g.s.visible = base > 0.02;
      g.s.alpha = base * (0.93 + Math.sin(this.frame / 22 + g.ph) * 0.07);
    }
  }

  private updateDayNight(): void {
    if (!this.nightTint || REDUCED) return;
    const { color, fire } = outdoorGrade(this.hourNow());
    const kind = this.theme?.kind;
    this.night = kind === 'outdoor' ? fire : kind === 'interior' ? fire * 0.7 : 0;
    // rooms only take a shade of the sky; caves have their own dark
    const sky = kind === 'outdoor' ? color : kind === 'interior' ? mixColor(0xffffff, color, 0.2) : 0xffffff;
    if (sky !== this.nightTint.tint) this.nightTint.tint = sky;
    this.nightTint.visible = sky !== 0xffffff;
    const k = this.ease(0.04);
    this.fireflyVis += (fire - this.fireflyVis) * k;
  }
  private fireflyVis = 0;
  private hourCache = { at: -1e9, hr: 12 };
  /** The clock hour, re-read at most once a second instead of allocating a Date every frame. */
  private hourNow(): number {
    const now = performance.now();
    if (now - this.hourCache.at > 1000) {
      const d = new Date();
      this.hourCache = { at: now, hr: d.getHours() + d.getMinutes() / 60 };
    }
    return this.hourCache.hr;
  }
  /** Per-frame easing factor that behaves the same at any frame rate. */
  private ease(k: number): number {
    return 1 - Math.pow(1 - k, this.dt);
  }

  private updateAmbient(): void {
    if (REDUCED) return;
    const w = this.width(), h = this.height();
    for (const a of this.ambient) {
      a.s.x += a.vx * this.dt; a.s.y += a.vy * this.dt;
      if (a.s.x < -8) a.s.x = w + 8; if (a.s.x > w + 8) a.s.x = -8;
      if (a.s.y < -8) a.s.y = h + 8; if (a.s.y > h + 8) a.s.y = -8;
      a.s.alpha = this.fireflyVis * (0.4 + 0.6 * Math.abs(Math.sin(this.frame / 40 + a.ph)));
    }
  }

  private spawnParticle(wx: number, wy: number, color: number, size: number, vx: number, vy: number, life: number, grav: number): void {
    if (this.parts.length >= MAX_PARTICLES) return;
    const g = this.partPool.pop() ?? new this.PIXI.Sprite(this.PIXI.Texture.WHITE);
    g.anchor.set(0.5);
    g.width = size; g.height = size;
    g.tint = color; g.alpha = 1;
    g.x = wx; g.y = wy;
    this.particlesLayer.addChild(g);
    this.parts.push({ node: g, vx, vy, life, max: life, grav });
  }

  private readonly partPool: PSprite[] = [];
  private freeParticle(n: PContainer): void {
    n.removeFromParent();
    if (this.partPool.length < MAX_PARTICLES) this.partPool.push(n as PSprite);
    else n.destroy();
  }

  /* ------------------------------------------------------------- weather */

  /** A sparse pool of drifting petals gives outdoor maps a living breeze. */
  private buildPetals(map: MapDef): void {
    if (REDUCED || !this.fx) return;
    if (!this.petalLayer) {
      this.petalLayer = new this.PIXI.Container();
      this.petalLayer.eventMode = 'none';
      this.fx.addChild(this.petalLayer);
    }
    clearLayer(this.petalLayer);
    this.petals = [];
    if (!map.outdoor || map.weather === 'rain' || map.weather === 'snow' || map.weather === 'sandstorm') return;
    const w = this.width(), h = this.height();
    const color = this.theme?.kind === 'outdoor' ? this.theme.petal : 0x9fd77a;
    for (let i = 0; i < 10; i++) {
      const g = new this.PIXI.Sprite(this.PIXI.Texture.WHITE);
      g.anchor.set(0.5);
      g.width = 4; g.height = 2.4; g.tint = color; g.alpha = 0.8;
      g.x = Math.random() * w;
      g.y = Math.random() * h;
      g.rotation = Math.random() * Math.PI;
      this.petalLayer.addChild(g);
      this.petals.push({ g, vx: -0.25 - Math.random() * 0.35, vy: 0.35 + Math.random() * 0.4, ph: Math.random() * 6.28 });
    }
  }

  private updatePetals(): void {
    if (REDUCED || !this.petals.length) return;
    const w = this.width(), h = this.height();
    for (const p of this.petals) {
      p.g.x += (p.vx + Math.sin(this.frame / 34 + p.ph) * 0.3) * this.dt;
      p.g.y += p.vy * this.dt;
      p.g.rotation += 0.012 * this.dt;
      if (p.g.y > h + 6 || p.g.x < -6) {
        p.g.y = -6;
        p.g.x = Math.random() * (w + 30);
      }
    }
  }

  /** Rebuild the ambient weather field (rain streaks / drifting snow) for a map. */
  private buildWeather(kind: WeatherKind | undefined): void {
    if (REDUCED || !this.weatherLayer) return;
    this.weather = kind ?? null;
    clearLayer(this.weatherLayer);
    this.rain = [];
    this.snow = [];
    const pixi = this.PIXI;
    const w = this.width(), h = this.height();
    if (this.weatherTint) {
      this.weatherTint.clear();
      const tint =
        kind === 'rain' ? 0x2a3d66
        : kind === 'snow' ? 0x9fc2e0
        : kind === 'sandstorm' ? 0xc2a15a
        : kind === 'sun' ? 0xffcf7a
        : 0x000000;
      this.weatherCol = tint;
      if (kind) this.weatherTint.rect(0, 0, w, h).fill(tint);
    }
    if (kind === 'rain') {
      for (let i = 0; i < 90; i++) {
        const g = new pixi.Sprite(pixi.Texture.WHITE);
        g.anchor.set(0.5, 0);
        g.width = 1.4; g.height = 11; g.rotation = 0.22; g.tint = 0xbcd4ff; g.alpha = 0.5;
        g.x = Math.random() * (w + 40); g.y = Math.random() * h;
        this.weatherLayer.addChild(g);
        this.rain.push({ g, vy: 13 + Math.random() * 4, vx: -3 });
      }
    } else if (kind === 'sandstorm') {
      // Dust streaks race sideways; reuse the rain pool with horizontal motion.
      for (let i = 0; i < 70; i++) {
        const g = new pixi.Sprite(pixi.Texture.WHITE);
        g.anchor.set(0, 0.5);
        g.width = 9.1; g.height = 1.3; g.rotation = 0.165; g.tint = 0xe8c98a; g.alpha = 0.45;
        g.x = Math.random() * (w + 40) - 20; g.y = Math.random() * h;
        this.weatherLayer.addChild(g);
        this.rain.push({ g, vy: (Math.random() - 0.5) * 1.2, vx: 8 + Math.random() * 5 });
      }
    } else if (kind === 'snow') {
      for (let i = 0; i < 64; i++) {
        const s = new pixi.Sprite(this.radial(16, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0)'));
        s.anchor.set(0.5);
        s.width = s.height = 2 + Math.random() * 3;
        s.x = Math.random() * w; s.y = Math.random() * h;
        this.weatherLayer.addChild(s);
        this.snow.push({ s, vy: 0.7 + Math.random() * 1.1, ph: Math.random() * 6.28 });
      }
    }
  }

  private weatherCol = 0;
  /** Re-fit the full-screen weather tint after a resize (particles just keep wrapping). */
  private layoutWeather(): void {
    if (!this.weatherTint || !this.weather) return;
    const w = this.width(), h = this.height();
    this.weatherTint.clear().rect(0, 0, w, h).fill(this.weatherCol);
  }

  private updateWeather(): void {
    if (REDUCED) return;
    const w = this.width(), h = this.height();
    if (this.weatherTint) {
      const target =
        this.weather === 'rain' ? 0.22
        : this.weather === 'snow' ? 0.14
        : this.weather === 'sandstorm' ? 0.2
        : this.weather === 'sun' ? 0.1
        : 0;
      this.weatherTint.alpha += (target * (1 - this.night * 0.75) - this.weatherTint.alpha) * this.ease(0.05);
    }
    for (const r of this.rain) {
      r.g.y += r.vy * this.dt; r.g.x += r.vx * this.dt;
      if (r.g.y > h) { r.g.y = -12; r.g.x = Math.random() * (w + 40); }
      if (r.g.y < -12) { r.g.y = h + 6; r.g.x = Math.random() * (w + 40); }
      if (r.g.x < -20) r.g.x = w + 10;
      else if (r.g.x > w + 20) r.g.x = -14;
    }
    for (const f of this.snow) {
      f.s.y += f.vy * this.dt;
      f.s.x += Math.sin(this.frame / 40 + f.ph) * 0.5 * this.dt;
      if (f.s.y > h + 4) { f.s.y = -4; f.s.x = Math.random() * w; }
      if (f.s.x < -6) f.s.x = w + 6; else if (f.s.x > w + 6) f.s.x = -6;
    }
  }

  dust(tileX: number, tileY: number): void {
    if (REDUCED) return;
    const cx = (tileX + 0.5) * TILE_PX, cy = (tileY + 0.9) * TILE_PX;
    for (let i = 0; i < 4; i++) this.spawnParticle(cx + (Math.random() - 0.5) * 6, cy, 0xcaa86a, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 0.6, -0.4 - Math.random() * 0.4, 22, 0.04);
  }

  leaves(tileX: number, tileY: number): void {
    if (REDUCED) return;
    const cx = (tileX + 0.5) * TILE_PX, cy = (tileY + 0.5) * TILE_PX;
    for (let i = 0; i < 6; i++) this.spawnParticle(cx + (Math.random() - 0.5) * 10, cy, 0x3fa35a, 2 + Math.random() * 2, (Math.random() - 0.5) * 1.2, -0.6 - Math.random() * 0.6, 28, 0.03);
  }

  private updateParticles(): void {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]!;
      p.vy += p.grav * this.dt;
      p.node.x += p.vx * this.dt; p.node.y += p.vy * this.dt;
      p.life -= this.dt;
      p.node.alpha = Math.max(0, p.life / p.max);
      if (p.life <= 0) { this.freeParticle(p.node); this.parts.splice(i, 1); }
    }
  }
}
