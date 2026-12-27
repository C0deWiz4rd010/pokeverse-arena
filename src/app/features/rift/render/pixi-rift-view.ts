/** The picture of Rift Hunter with PixiJS. The page calls {@link draw}; nothing runs by itself. */
import type { PokemonType } from '../../../core/utils/type-chart';
import type { RoomSpec } from '../../../game/rift/types';
import type { World } from '../../../game/rift/world';
import { mixColor } from '../../rpg/overworld/grade';
import type { Pixi, PApplication, PContainer, PSprite } from '../../rpg/overworld/pixi-types';
import { buildScene } from '../../rpg/overworld/scene';
import { VOID, loadSheets, paintScene, type Sheets } from '../../rpg/overworld/tile-renderer';
import { roomMap, zoneTheme } from '../room-map';
import { Areas } from './areas';
import { BossShow } from './boss-show';
import { EffectSheet } from './effect-sheet';
import { FigureAtlas } from './figure-atlas';
import { Figures } from './figures';
import type { Frame, Look } from './frame';
import { Moments } from './moments';
import { Numbers } from './numbers';
import { Puffs } from './puffs';
import { QUALITY, QualityGuard } from './quality';
import { cameraAxis, eyeLevel, zoomFor } from './rift-camera';
import type { RiftView, RiftViewOptions } from './rift-view';
import { SheetTextures } from './sheet-textures';
import { Shots } from './shots';

/** Effects never jump further than this, whatever held a frame up. */
const LONGEST_FRAME_MS = 50;
/** When you are hurt: art pixels and milliseconds. */
const HURT = [1.5, 180] as const;

/** Everything on the screen, built once per WebGL context. */
interface Stage {
  readonly PIXI: Pixi;
  readonly app: PApplication;
  readonly world: PContainer;
  /** The painted room below and above the figures. */
  readonly below: PSprite;
  readonly above: PSprite;
  readonly sheet: EffectSheet;
  readonly areas: Areas;
  readonly figures: Figures;
  readonly shots: Shots;
  readonly moments: Moments;
  readonly numbers: Numbers;
  readonly puffs: Puffs;
  readonly boss: BossShow;
}

/** What the painted scenery covers, in art pixels. */
interface Bounds {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export class PixiRiftView implements RiftView {
  private host: HTMLElement | null = null;
  private stage: Stage | null = null;
  private sheets: Sheets | null = null;
  private atlas: FigureAtlas | null = null;
  private roomArt: SheetTextures[] = [];
  private bounds: Bounds = { left: 0, top: 0, right: 0, bottom: 0 };
  private observer: ResizeObserver | null = null;
  private destroyed = false;
  private contextLost = false;

  private readonly quality = new QualityGuard();
  private frame: Frame;
  private zoom = 2;
  private drawnAt = 0;
  /** Milliseconds the last picture took. */
  private drawMs = 0;
  /** Device pixels per CSS pixel in full quality. */
  private readonly sharpness: number;
  /** Milliseconds the picture still shakes, out of so many, and how far. */
  private shake = 0;
  private shakeMs = 1;
  private shakeSize = 0;
  /** What was drawn last, to draw it again after a resize or a lost context. */
  private shown: World | null = null;

  constructor(private readonly options: RiftViewOptions) {
    this.frame = { dt: 0, alpha: 0, scale: 2, ...options.look };
    // A phone's 3x panel would shade 9x the pixels for no visible gain.
    this.sharpness = options.lean ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  }

  /* ------------------------------------------------------------- set up */

  async mount(host: HTMLElement): Promise<void> {
    this.host = host;
    await import('pixi.js/unsafe-eval'); // the content security policy allows no `new Function`
    const PIXI = await import('pixi.js');
    if (this.destroyed) return;
    const app = new PIXI.Application();
    await app.init({
      // No silent change to the canvas renderer, which could not keep up.
      preference: ['webgl'],
      width: host.clientWidth || 320,
      height: host.clientHeight || 480,
      background: VOID,
      antialias: false,
      autoDensity: true,
      resolution: this.sharpness,
      autoStart: false,
      eventMode: 'none',
      eventFeatures: { move: false, globalMove: false, click: false, wheel: false },
    });
    if (this.destroyed) {
      release(app);
      return;
    }
    this.stage = buildStage(PIXI, app);
    app.canvas.addEventListener('webglcontextlost', this.onLost);
    app.canvas.addEventListener('webglcontextrestored', this.onRestored);
    host.appendChild(app.canvas);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
  }

  async load(_zone: RoomSpec['zone'], species: readonly number[]): Promise<void> {
    if (!this.stage) return;
    const typeOf = (id: number): PokemonType => this.options.typeOf(id);
    const atlas = new FigureAtlas(this.stage.PIXI, [...new Set(species)], typeOf);
    const [sheets] = await Promise.all([loadSheets(), atlas.load()]);
    if (this.destroyed || !this.stage) {
      atlas.destroy();
      return;
    }
    this.sheets = sheets;
    const old = this.atlas;
    const { figures } = this.stage;
    figures.clear();
    this.atlas = figures.atlas = atlas;
    old?.destroy();
    // Whoever stood there may have no picture any more, so a resize must not paint them again.
    this.shown = null;
  }

  setRoom(room: RoomSpec): void {
    const { stage, sheets } = this;
    if (!stage || !sheets) return;
    const theme = zoneTheme(room.zone);
    const painted = paintScene(sheets, buildScene(roomMap(room), undefined, theme));
    const mood = theme.kind === 'outdoor' ? theme.mood : undefined;
    const old = this.roomArt;
    this.roomArt = [painted.below, painted.above].map((picture, i) => {
      const art = new SheetTextures(stage.PIXI, picture, 'nearest');
      const sprite = i ? stage.above : stage.below;
      sprite.texture = art.cut(0, 0, picture.width, picture.height);
      sprite.position.set(painted.x, painted.y);
      sprite.tint = mood ? mixColor(0xffffff, mood.color, mood.alpha) : 0xffffff;
      return art;
    });
    for (const art of old) art.destroy();
    this.bounds = {
      left: painted.x,
      top: painted.y,
      right: painted.x + painted.below.width,
      bottom: painted.y + painted.below.height,
    };
    stage.areas.clear();
    stage.figures.clear();
    stage.moments.clear();
    stage.numbers.clear();
    stage.puffs.clear();
    stage.boss.clear();
    this.shown = null;
    this.shake = 0;
  }

  /* --------------------------------------------------------------- draw */

  ticked(w: World): void {
    this.stage?.moments.ticked(w);
    this.stage?.boss.ticked(w);
  }

  draw(w: World, alpha: number): void {
    const now = performance.now();
    const ms = now - this.drawnAt;
    this.drawnAt = now;
    if (this.quality.watch(ms, this.drawMs)) this.applyQuality();
    this.frame.dt = Math.min(ms, LONGEST_FRAME_MS);
    this.frame.alpha = alpha;
    this.shown = w;
    this.paint(w);
    this.drawMs = performance.now() - now;
  }

  private paint(w: World): void {
    const { stage, frame, zoom } = this;
    if (!stage || this.contextLost) return;
    const { app, world, areas, figures, shots, moments, numbers, puffs, boss } = stage;
    const { level } = this.quality;
    const withPuffs = !frame.calm && level < QUALITY.noParticles;
    frame.scale = zoom * app.renderer.resolution;
    areas.draw(w, frame);
    figures.draw(w, frame, areas.aiming, moments, level < QUALITY.noNumbers, withPuffs);
    shots.draw(w, frame);
    moments.draw(frame, figures.heroX, figures.heroTop);
    numbers.draw(frame);
    puffs.draw(frame);

    if (figures.heroHurt) this.jolt(HURT);
    if (boss.jolt) this.jolt(boss.jolt);
    boss.jolt = null;
    let dx = 0;
    let dy = 0;
    if (this.shake > 0) {
      const strength = (this.shakeSize * this.shake) / this.shakeMs;
      dx = (Math.random() * 2 - 1) * strength;
      dy = (Math.random() * 2 - 1) * strength;
      this.shake -= frame.dt;
    }
    boss.look(w, frame, figures.heroX, figures.heroY);
    const { width, height } = app.screen;
    const { left, top, right, bottom } = this.bounds;
    const eye = Math.round(height * eyeLevel(width, height));
    const x = cameraAxis(boss.eyeX + dx, Math.round(width / 2), width, zoom, left, right);
    const y = cameraAxis(boss.eyeY + dy, eye, height, zoom, top, bottom);
    const { resolution } = app.renderer;
    world.position.set(
      Math.round(x * resolution) / resolution,
      Math.round(y * resolution) / resolution,
    );
    const { x: atX, y: atY } = world.position;
    boss.draw(w, frame, app.screen, zoom, atX, atY, figures.heroX, figures.heroY, withPuffs);
    app.render();
  }

  /** The stronger one goes on. Calm motion never shakes. */
  private jolt([size, ms]: readonly [number, number]): void {
    if (this.frame.calm) return;
    if (this.shake > 0 && (this.shakeSize * this.shake) / this.shakeMs > size) return;
    this.shakeSize = size;
    this.shake = this.shakeMs = ms;
  }

  resize(): void {
    const { stage, host } = this;
    if (!stage || !host) return;
    const { clientWidth: width, clientHeight: height } = host;
    if (!width || !height) return;
    const { renderer, screen } = stage.app;
    if (width !== screen.width || height !== screen.height) renderer.resize(width, height);
    this.zoom = zoomFor(width, height);
    stage.world.scale.set(this.zoom);
    this.repaint();
  }

  setLook(look: Look): void {
    this.frame = { ...this.frame, ...look };
    if (look.calm) this.shake = 0;
    this.repaint();
  }

  /** Particles and numbers are left out while painting; the number of pixels changes here. */
  private applyQuality(): void {
    if (!this.stage) return;
    const { canvas, renderer, screen } = this.stage.app;
    // So that a measurement can tell a full picture from a reduced one.
    canvas.dataset['quality'] = String(this.quality.level);
    const resolution = this.quality.level < QUALITY.fewerPixels ? this.sharpness : 1;
    if (renderer.resolution !== resolution)
      renderer.resize(screen.width, screen.height, resolution);
  }

  /** The last picture once more, without letting time pass. */
  private repaint(): void {
    this.frame.dt = 0;
    if (this.shown) this.paint(this.shown);
  }

  /* ------------------------------------------------------- lost and gone */

  private readonly onLost = (e: Event): void => {
    // Without this the browser never gives the context back.
    e.preventDefault();
    this.contextLost = true;
    this.options.lost(true);
  };

  private readonly onRestored = (): void => {
    this.contextLost = false;
    this.repaint();
    this.options.lost(false);
  };

  destroy(): void {
    this.destroyed = true;
    this.observer?.disconnect();
    this.shown = null;
    const { stage } = this;
    this.stage = null;
    if (!stage) return;
    const { canvas } = stage.app;
    canvas.removeEventListener('webglcontextlost', this.onLost);
    canvas.removeEventListener('webglcontextrestored', this.onRestored);
    // Puts its sprites away, so it needs them alive; the rest goes after everything that shows it.
    stage.areas.clear();
    release(stage.app);
    stage.sheet.destroy();
    this.atlas?.destroy();
    for (const art of this.roomArt) art.destroy();
  }
}

/** Ends an application and hands its context back: browsers limit the live ones. */
function release(app: PApplication): void {
  const { gl } = app.renderer as unknown as { gl?: WebGLRenderingContext };
  app.destroy(true, { children: true, texture: false });
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
}

function buildStage(PIXI: Pixi, app: PApplication): Stage {
  // A group of its own, so that moving the camera does not touch a single sprite in it.
  const world = new PIXI.Container({ isRenderGroup: true });
  app.stage.addChild(world);
  const layer = (): PContainer => world.addChild(new PIXI.Container());
  const picture = (): PSprite => world.addChild(new PIXI.Sprite(PIXI.Texture.EMPTY));
  // From back to front; the rims of the warnings lie over the crowd, see `Rims`.
  const below = picture();
  const floor = layer();
  const shadows = layer();
  const bodies = layer();
  const above = picture();
  const strongRims = layer();
  const front = layer();
  const effects = layer();
  const rims = layer();
  const signs = layer();
  const amounts = layer();
  const top = layer();

  const sheet = new EffectSheet(PIXI);
  const puffs = new Puffs(PIXI, effects, sheet);
  const numbers = new Numbers(PIXI, amounts, sheet);
  const moments = new Moments(PIXI, { effects, top }, sheet);
  return {
    PIXI,
    app,
    world,
    below,
    above,
    sheet,
    puffs,
    numbers,
    moments,
    boss: new BossShow(PIXI, top, sheet, moments, puffs),
    areas: new Areas(PIXI, floor, { usual: rims, strong: strongRims }),
    figures: new Figures(PIXI, { shadows, bodies, front, signs, top }, sheet, numbers, puffs),
    shots: new Shots(PIXI, effects, sheet),
  };
}
