import { TILE_PX, tileHash } from './atlas';
import { ITEM_BALL, LEAFY_PLANT, SPROUT_PLANT, berryCluster, plantFruit } from './props';
import type { GardenPlant } from './garden-plants';
import type { Op, ScenePlan } from './plan';
import type { MapDef } from '../../../game/rpg/rpg-types';
import type { Theme } from '../../../game/rpg/regions';
import type { AtlasTextures } from './atlas-textures';
import type { ViewRect } from './camera';
import { REDUCED, clearLayer, type Pixi, type PContainer, type PSprite } from './pixi-types';

/** Tiles per culling block edge. */
export const CHUNK = 8;

interface Chunk {
  readonly c: PContainer;
  readonly x0: number;
  readonly y0: number;
}

interface Animated {
  readonly s: PSprite;
  /** Tile position, for culling. */
  readonly x: number;
  readonly y: number;
  readonly seed: number;
}

/**
 * The map's static scene, built from a {@link ScenePlan} in {@link CHUNK}-sized culling blocks:
 * the ground, what stands on it, what reaches over the walkers, plus the little things that move
 * (water, flowers, flags) and the things lying around (items, berry bushes).
 */
export class MapBuilder {
  private readonly chunks = new Map<string, Chunk>();
  private ripples: Animated[] = [];
  private glints: Animated[] = [];
  private flowers: (Animated & { readonly baseX: number })[] = [];
  private flags: Animated[] = [];
  /** Item flag → its ball, so a pick-up disappears without rebuilding the map. */
  private readonly balls = new Map<string, PSprite>();
  private view: ViewRect = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };

  constructor(
    private readonly PIXI: Pixi,
    private readonly textures: AtlasTextures,
    private readonly groundLayer: PContainer,
    private readonly decorLayer: PContainer,
    private readonly overLayer: PContainer,
    /** Items and bushes share the actors' layer (the caller clears it before a build). */
    private readonly entitiesLayer: PContainer,
  ) {}

  build(map: MapDef, plan: ScenePlan, theme: Theme, flags: Readonly<Record<string, boolean>>, ripe: (x: number, y: number) => boolean, planted: readonly GardenPlant[] = []): void {
    for (const ch of this.chunks.values()) ch.c.destroy({ children: true });
    this.chunks.clear();
    this.balls.clear();
    this.ripples = [];
    this.glints = [];
    this.flowers = [];
    this.flags = [];
    for (const layer of [this.groundLayer, this.decorLayer, this.overLayer]) clearLayer(layer);

    for (const op of plan.ground) this.add('ground', this.groundLayer, op);
    this.water(plan, theme);
    for (const op of plan.decor) this.add('decor', this.decorLayer, op);
    for (const op of plan.sway) {
      const s = this.add('decor', this.decorLayer, op);
      this.flowers.push({ s, baseX: op.x, x: op.x / TILE_PX, y: op.y / TILE_PX, seed: tileHash(op.x, op.y) % 400 });
    }
    for (const f of plan.flags) {
      const s = new this.PIXI.Sprite(this.textures.rect('flag', 0, 0, TILE_PX, TILE_PX));
      s.position.set(f.x, f.y);
      this.chunk('over', this.overLayer, f.x, f.y).addChild(s);
      this.flags.push({ s, x: f.x / TILE_PX, y: f.y / TILE_PX, seed: (f.x / TILE_PX) * 3 });
    }
    for (const op of plan.over) this.add('over', this.overLayer, op);

    // ground items
    for (const it of map.items) {
      if (flags[it.flag]) continue;
      const ball = new this.PIXI.Sprite(this.textures.rect('props', ITEM_BALL.sx, ITEM_BALL.sy, TILE_PX, TILE_PX));
      ball.position.set(it.x * TILE_PX, it.y * TILE_PX);
      ball.zIndex = (it.y + 0.4) * TILE_PX;
      this.balls.set(it.flag, ball);
      this.entitiesLayer.addChild(ball);
    }
    // daily berry bushes — ripe ones carry berries, picked ones sit dull
    for (const f of map.forage ?? []) this.entitiesLayer.addChild(this.bush(theme, f.x, f.y, ripe(f.x, f.y)));
    // the garden's plots, growing or ready
    for (const p of planted) this.entitiesLayer.addChild(this.plant(p));
  }

  /** Take away the balls of items that have been picked up since the build. */
  removePicked(flags: Readonly<Record<string, boolean>>): void {
    for (const [flag, ball] of this.balls) {
      if (!flags[flag]) continue;
      ball.destroy();
      this.balls.delete(flag);
    }
  }

  /** Hide chunks outside the camera, and remember the view for the tile animation. */
  cull(view: ViewRect): void {
    this.view = view;
    // ops may reach a couple of tiles past their chunk (trees, roofs)
    const pad = 3;
    for (const ch of this.chunks.values()) {
      ch.c.visible =
        ch.x0 + CHUNK + pad >= view.left && ch.x0 - pad <= view.right && ch.y0 + CHUNK + pad >= view.top && ch.y0 - pad <= view.bottom;
    }
  }

  animate(frame: number): void {
    if (REDUCED) return;
    const v = this.view;
    const seen = (a: Animated): boolean => a.x >= v.left - 1 && a.x <= v.right && a.y >= v.top - 1 && a.y <= v.bottom;
    for (const r of this.ripples) {
      if (!seen(r)) continue;
      const i = Math.floor((frame + r.seed) / 14) % 4;
      r.s.texture = this.textures.rect('ripples', i * TILE_PX, 0, TILE_PX, TILE_PX);
    }
    for (const g of this.glints) {
      if (!seen(g)) continue;
      // brief sparkles that wander tile to tile
      const ph = Math.sin((frame + g.seed * 7) / 60);
      g.s.alpha = ph > 0.8 ? (ph - 0.8) * 4.5 : 0;
    }
    for (const f of this.flowers) {
      if (seen(f)) f.s.x = f.baseX + (Math.floor((frame + f.seed) / 26) % 4 === 0 ? 1 : 0);
    }
    for (const f of this.flags) {
      if (!seen(f)) continue;
      const i = Math.floor((frame + f.seed * 5) / 10) % 4;
      f.s.texture = this.textures.rect('flag', i * TILE_PX, 0, TILE_PX, TILE_PX);
    }
  }

  private water(plan: ScenePlan, theme: Theme): void {
    // the bog's water glints violet
    const tint = theme.kind === 'outdoor' && theme.water[0] === 13 && theme.water[1] === 6 ? 0xe8d0e8 : 0xffffff;
    for (const w of plan.water) {
      const h = tileHash(w.x, w.y);
      const px = w.x * TILE_PX, py = w.y * TILE_PX;
      // sparse, or a sea turns into a pattern of dots
      if (w.ripple && w.open && h % 7 === 0) {
        const s = new this.PIXI.Sprite(this.textures.rect('ripples', 0, 0, TILE_PX, TILE_PX));
        s.position.set(px, py);
        this.chunk('ground', this.groundLayer, px, py).addChild(s);
        this.ripples.push({ s, x: w.x, y: w.y, seed: h % 97 });
      }
      const s = new this.PIXI.Sprite(this.PIXI.Texture.WHITE);
      s.width = 3;
      s.height = 1;
      s.tint = tint;
      s.alpha = 0;
      s.position.set(px + 4 + (h % 7), py + 5 + (h % 5));
      this.chunk('ground', this.groundLayer, px, py).addChild(s);
      this.glints.push({ s, x: w.x, y: w.y, seed: h % 101 });
    }
  }

  private add(layer: string, parent: PContainer, op: Op): PSprite {
    let s: PSprite;
    if (op.s === 'solid') {
      s = new this.PIXI.Sprite(this.PIXI.Texture.WHITE);
      s.width = op.w;
      s.height = op.h;
      s.tint = op.color;
    } else {
      s = new this.PIXI.Sprite(this.textures.rect(op.s, op.sx, op.sy, op.w, op.h));
      if (op.tint !== undefined) s.tint = op.tint;
    }
    s.position.set(op.x, op.y);
    this.chunk(layer, parent, op.x, op.y).addChild(s);
    return s;
  }

  /** The chunk of a layer holding map pixel (px, py); created on first use. */
  private chunk(layer: string, parent: PContainer, px: number, py: number): PContainer {
    const size = CHUNK * TILE_PX;
    const cx = Math.floor(px / size), cy = Math.floor(py / size);
    const key = `${layer}:${cx},${cy}`;
    let ch = this.chunks.get(key);
    if (!ch) {
      const c = new this.PIXI.Container();
      c.eventMode = 'none';
      // rows drawn later lie in front, so chunks are kept in row order
      c.zIndex = cy * 1000 + cx;
      ch = { c, x0: cx * CHUNK, y0: cy * CHUNK };
      this.chunks.set(key, ch);
      parent.addChild(c);
    }
    return ch.c;
  }

  /** A forage bush, ripe ones with berries on top. */
  private bush(theme: Theme, x: number, y: number, ripe: boolean): PContainer {
    const c = new this.PIXI.Container();
    c.position.set(x * TILE_PX, y * TILE_PX);
    c.zIndex = y * TILE_PX;
    const [col, row] = theme.kind === 'outdoor' ? theme.bush : [1, 10];
    const leaves = new this.PIXI.Sprite(this.textures.rect('nature', col * TILE_PX, row * TILE_PX, TILE_PX, TILE_PX));
    if (!ripe) leaves.tint = 0x9aa39a;
    c.addChild(leaves);
    if (ripe) c.addChild(this.propSprite(berryCluster()));
    return c;
  }

  private plant(p: GardenPlant): PContainer {
    const c = new this.PIXI.Container();
    c.position.set(p.x * TILE_PX, p.y * TILE_PX);
    c.zIndex = p.y * TILE_PX;
    c.addChild(this.propSprite(p.stage === 'sprout' ? SPROUT_PLANT : LEAFY_PLANT));
    if (p.stage === 'ripe') c.addChild(this.propSprite(plantFruit(p.berry)));
    return c;
  }

  private propSprite(at: { sx: number; sy: number }): PSprite {
    return new this.PIXI.Sprite(this.textures.rect('props', at.sx, at.sy, TILE_PX, TILE_PX));
  }
}
