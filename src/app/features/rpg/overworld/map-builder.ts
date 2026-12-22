import {
  DOOR_OVERLAY,
  FLOWER_VARIANTS,
  GRASS,
  GRASS_VARIANTS,
  INDOOR_FLOOR,
  LILY_PAD,
  PINE,
  TALLGRASS_TUFT,
  TILE_ART,
  TILE_PX,
  TREE_SOLO,
  WATER_BASE,
  WATER_DEEP,
  WATER_GLINT,
  WATER_RIPPLE,
  pathAutoIndex,
  tileHash,
  wallAutoIndex,
  type Sheet,
  type TileArt,
} from './atlas';
import type { MapDef, TileKind } from '../../../game/rpg/rpg-types';
import type { AtlasTextures } from './atlas-textures';
import type { ViewRect } from './camera';
import { REDUCED, clearLayer, type Pixi, type PContainer, type PGraphics, type PSprite } from './pixi-types';

/** Tiles per culling block edge. */
export const CHUNK = 8;

/**
 * The map's static scene: tiles, shorelines, tall grass and props in {@link CHUNK}-sized culling
 * blocks, treetops on their own layer, plus the things lying on it (items, berry bushes).
 */
export class MapBuilder {
  /** Static tiles grouped in CHUNK x CHUNK blocks so off-screen blocks cost nothing. */
  private readonly chunks = new Map<string, { c: PContainer; x0: number; y0: number }>();
  private waterTiles: { g: PGraphics; glint?: PGraphics; foam?: PGraphics; x: number; y: number }[] = [];
  private grassTiles: { c: PContainer; tufts: PSprite[]; x: number; y: number }[] = [];
  private canopyTops: { s: PSprite; x: number; y: number }[] = [];
  /** Item flag → its ball, so a pick-up disappears without rebuilding the map. */
  private readonly balls = new Map<string, PContainer>();
  private view: ViewRect = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };

  constructor(
    private readonly PIXI: Pixi,
    private readonly textures: AtlasTextures,
    private readonly tilesLayer: PContainer,
    private readonly canopyLayer: PContainer,
    /** Items and bushes share the actors' layer (the caller clears it before a build). */
    private readonly entitiesLayer: PContainer,
  ) {}

  build(map: MapDef, flags: Readonly<Record<string, boolean>>, ripe: (x: number, y: number) => boolean): void {
    for (const ch of this.chunks.values()) ch.c.destroy({ children: true });
    this.chunks.clear();
    clearLayer(this.canopyLayer);
    this.balls.clear();
    this.canopyTops = [];
    this.waterTiles = [];
    this.grassTiles = [];

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const kind = map.tiles[y]![x]! as TileKind;
        // ground underlay so decorations/walls sit on something; outdoor grass
        // sprinkles seeded texture variants for a hand-planted meadow look
        if (map.outdoor) {
          const h = tileHash(x, y);
          this.drawArt(h % 4 === 0 ? GRASS_VARIANTS[h % GRASS_VARIANTS.length]! : GRASS, x, y);
          // sprinkle rare colour-graded wildflowers on open grass for a lived-in meadow
          if (kind === 'grass' && h % 37 === 0)
            this.drawArt(FLOWER_VARIANTS[(h >> 3) % FLOWER_VARIANTS.length]!, x, y);
          // scatter the odd mossy rock elsewhere so meadows aren't a flat carpet
          else if (kind === 'grass' && h % 53 === 0) this.drawRock(x, y, h);
        } else {
          this.drawArt(INDOOR_FLOOR, x, y);
        }
        if (kind !== 'grass' && kind !== 'floor') this.drawTile(kind, x, y, map);
      }
    }

    // ground items
    for (const it of map.items) {
      if (flags[it.flag]) continue;
      const ball = this.makeBall(it.x, it.y);
      this.balls.set(it.flag, ball);
      this.entitiesLayer.addChild(ball);
    }
    // daily berry bushes — ripe ones glow amber, picked ones sit dull
    for (const f of map.forage ?? []) {
      this.entitiesLayer.addChild(this.makeBush(f.x, f.y, ripe(f.x, f.y)));
    }
  }

  /** Take away the balls of items that have been picked up since the build. */
  removePicked(flags: Readonly<Record<string, boolean>>): void {
    for (const [flag, ball] of this.balls) {
      if (!flags[flag]) continue;
      ball.destroy({ children: true });
      this.balls.delete(flag);
    }
  }

  /** Hide chunks and treetops outside the camera, and remember the view for the tile animation. */
  cull(view: ViewRect): void {
    this.view = view;
    for (const ch of this.chunks.values()) {
      ch.c.visible = ch.x0 + CHUNK >= view.left && ch.x0 <= view.right && ch.y0 + CHUNK >= view.top && ch.y0 <= view.bottom;
    }
    for (const t of this.canopyTops) t.s.visible = t.x >= view.left - 1 && t.x <= view.right && t.y >= view.top - 1 && t.y <= view.bottom;
  }

  animate(frame: number): void {
    if (REDUCED) return;
    const t = frame;
    const v = this.view;
    for (const w of this.waterTiles) {
      if (w.x < v.left || w.x > v.right || w.y < v.top || w.y > v.bottom) continue;
      w.g.x = Math.sin(t / 30 + w.x) * 2;
      w.g.alpha = 0.7 + Math.sin(t / 25 + w.y) * 0.25;
      if (w.glint) {
        // brief sparkles that wander tile to tile
        const ph = Math.sin(t / 90 + w.x * 2.7 + w.y * 1.9);
        w.glint.alpha = ph > 0.92 ? (ph - 0.92) * 11 : 0;
      }
      // surf line laps the shore — a slow breathing pulse per edge tile
      if (w.foam) w.foam.alpha = 0.6 + Math.sin(t / 18 + w.x * 1.3 + w.y * 0.7) * 0.32;
    }
    for (const g of this.grassTiles) {
      if (g.x < v.left || g.x > v.right || g.y < v.top || g.y > v.bottom) continue;
      const sway = Math.sin(t / 22 + g.c.x * 0.08);
      for (let i = 0; i < g.tufts.length; i++) g.tufts[i]!.skew.x = sway * (i === 0 ? 0.12 : -0.09);
    }
  }

  /** True when the neighbor tile joins a path run (paths flow into doors). */
  private joinsPath(map: MapDef, x: number, y: number): boolean {
    const k = map.tiles[y]?.[x];
    return k === 'path' || k === 'door';
  }

  private drawTile(kind: TileKind, x: number, y: number, map: MapDef): void {
    const art = TILE_ART[kind];
    if ('proc' in art) {
      if (art.proc === 'water') this.chunk(x, y).addChild(this.makeWater(x, y, map));
      else this.chunk(x, y).addChild(this.makeTallGrass(x, y));
      return;
    }
    if (kind === 'path') {
      const i = pathAutoIndex(
        this.joinsPath(map, x, y - 1), this.joinsPath(map, x + 1, y),
        this.joinsPath(map, x, y + 1), this.joinsPath(map, x - 1, y),
      );
      this.drawArt({ sheet: 'world', i }, x, y);
      return;
    }
    if (kind === 'wall') {
      const isWall = (tx: number, ty: number): boolean => map.tiles[ty]?.[tx] === 'wall';
      const floorish = (tx: number, ty: number): boolean => {
        const k = map.tiles[ty]?.[tx];
        return k === 'floor' || k === 'rug' || k === 'counter' || k === 'door';
      };
      const i = wallAutoIndex(
        isWall(x, y - 1), isWall(x + 1, y), isWall(x, y + 1), isWall(x - 1, y),
        floorish(x + 1, y), floorish(x, y - 1),
      );
      this.drawArt({ sheet: 'wall', i }, x, y);
      return;
    }
    if (kind === 'tree') {
      // a soft contact shadow grounds every trunk so forests gain depth
      const sx = x * TILE_PX + TILE_PX / 2;
      const shade = new this.PIXI.Graphics()
        .ellipse(sx, y * TILE_PX + TILE_PX * 0.9, TILE_PX * 0.34, TILE_PX * 0.12)
        .fill({ color: 0x000000, alpha: 0.16 });
      this.chunk(x, y).addChild(shade);
      const isTree = (tx: number): boolean => map.tiles[y]?.[tx] === 'tree';
      let runStart = x;
      while (isTree(runStart - 1)) runStart--;
      let runEnd = x;
      while (isTree(runEnd + 1)) runEnd++;
      const runLen = runEnd - runStart + 1;
      const offset = x - runStart;
      // Rows alternate pine halves so pairs fuse into full conifers; isolated
      // trunks and the odd tail of a row get the self-contained round tree.
      if (runLen === 1 || (runLen % 2 === 1 && x === runEnd)) {
        this.drawArt({ sheet: 'world', i: TREE_SOLO }, x, y);
        return;
      }
      const right = offset % 2 === 1;
      this.drawArt({ sheet: 'world', i: right ? PINE.botR : PINE.botL }, x, y);
      const top = new this.PIXI.Sprite(this.textures.tile('world', right ? PINE.topR : PINE.topL));
      top.x = x * TILE_PX;
      top.y = (y - 1) * TILE_PX;
      this.canopyLayer.addChild(top); // crown overlaps the tile above, over entities
      this.canopyTops.push({ s: top, x, y: y - 1 });
      return;
    }
    if (kind === 'rock' || kind === 'bush' || kind === 'stump') {
      this.drawProp(kind, x, y);
      return;
    }
    if (kind === 'door') {
      // outdoors the leaf sits in a house wall; indoors it lies on the floor
      if (map.outdoor) this.drawArt(art, x, y);
      const leaf = new this.PIXI.Sprite(this.textures.tile('world', DOOR_OVERLAY));
      leaf.x = x * TILE_PX;
      leaf.y = y * TILE_PX;
      this.chunk(x, y).addChild(leaf);
      return;
    }
    // grounded decorations already have grass under them from the base pass
    this.drawArt(art, x, y);
  }

  /** The chunk container holding tile (x, y); created on first use. */
  private chunk(x: number, y: number): PContainer {
    const cx = Math.floor(x / CHUNK), cy = Math.floor(y / CHUNK);
    const key = `${cx},${cy}`;
    let ch = this.chunks.get(key);
    if (!ch) {
      const c = new this.PIXI.Container();
      c.eventMode = 'none';
      ch = { c, x0: cx * CHUNK, y0: cy * CHUNK };
      this.chunks.set(key, ch);
      this.tilesLayer.addChild(c);
    }
    return ch.c;
  }

  private drawArt(art: TileArt, x: number, y: number): void {
    if ('proc' in art) return;
    const s = new this.PIXI.Sprite(this.textures.tile(art.sheet, art.i));
    s.x = x * TILE_PX;
    s.y = y * TILE_PX;
    if (art.tint !== undefined) s.tint = art.tint;
    this.chunk(x, y).addChild(s);
  }

  private makeWater(x: number, y: number, map: MapDef): PContainer {
    const pixi = this.PIXI;
    const c = new pixi.Container();
    c.x = x * TILE_PX; c.y = y * TILE_PX;
    const base = new pixi.Graphics().rect(0, 0, TILE_PX, TILE_PX).fill(WATER_BASE);
    c.addChild(base);
    // shorelines: a deep rim on every land side plus a bright foam thread that
    // laps the edge (foam pulses in animateTiles for a living surf line)
    const water = (tx: number, ty: number): boolean => (map.tiles[ty]?.[tx] ?? 'water') === 'water';
    const shore = new pixi.Graphics();
    const foam = new pixi.Graphics();
    const FOAM = { color: 0xeafcff, alpha: 0.9 } as const;
    const nN = !water(x, y - 1), nS = !water(x, y + 1), nW = !water(x - 1, y), nE = !water(x + 1, y);
    if (nN) { shore.rect(0, 0, TILE_PX, 2.5).fill(WATER_DEEP); foam.rect(0, 0, TILE_PX, 1).fill(FOAM); }
    if (nS) { shore.rect(0, TILE_PX - 2.5, TILE_PX, 2.5).fill(WATER_DEEP); foam.rect(0, TILE_PX - 1, TILE_PX, 1).fill(FOAM); }
    if (nW) { shore.rect(0, 0, 2.5, TILE_PX).fill(WATER_DEEP); foam.rect(0, 0, 1, TILE_PX).fill(FOAM); }
    if (nE) { shore.rect(TILE_PX - 2.5, 0, 2.5, TILE_PX).fill(WATER_DEEP); foam.rect(TILE_PX - 1, 0, 1, TILE_PX).fill(FOAM); }
    c.addChild(shore, foam);
    const h = tileHash(x, y);
    if (h % 13 === 0 && water(x, y - 1) && water(x, y + 1) && water(x - 1, y) && water(x + 1, y)) {
      // a lily pad drifts on calm open water (its baked bg matches WATER_BASE)
      c.addChild(new pixi.Sprite(this.textures.tile('world', LILY_PAD)));
    }
    const ripple = new pixi.Graphics().rect(0, 5, 8, 1.5).fill(WATER_RIPPLE).rect(6, 11, 8, 1.5).fill({ color: WATER_RIPPLE, alpha: 0.7 });
    const glint = new pixi.Graphics().rect(0, 0, 2, 2).fill(WATER_GLINT);
    glint.x = 3 + ((x * 7 + y * 13) % 10); glint.y = 2 + ((x * 5 + y * 3) % 9);
    glint.alpha = 0;
    c.addChild(ripple, glint);
    this.waterTiles.push({ g: ripple, glint, foam: nN || nS || nW || nE ? foam : undefined, x, y });
    return c;
  }

  private makeTallGrass(x: number, y: number): PContainer {
    const pixi = this.PIXI;
    const c = new pixi.Container();
    c.x = x * TILE_PX; c.y = y * TILE_PX;
    const gArt = GRASS as Extract<TileArt, { sheet: Sheet }>;
    // a darker bed makes encounter grass unmistakable next to plain meadow
    const bed = new pixi.Sprite(this.textures.tile(gArt.sheet, gArt.i));
    bed.tint = 0x9fdc74;
    c.addChild(bed);
    // three staggered tufts fill the tile — the classic dense-thicket read
    const tufts: PSprite[] = [];
    for (const [ox, oy, scale] of [[-3.5, 0, 0.9], [4, 1, 1], [0.5, -3, 0.8]] as const) {
      const tuft = new pixi.Sprite(this.textures.tile('world', TALLGRASS_TUFT));
      tuft.anchor.set(0.5, 1);
      tuft.x = TILE_PX / 2 + ox;
      tuft.y = TILE_PX + oy;
      tuft.scale.set(scale);
      tufts.push(tuft);
      c.addChild(tuft);
    }
    this.grassTiles.push({ c, tufts, x, y });
    return c;
  }

  /** A small mossy rock — pure decoration on the ground layer, no collision.
   *  Tone/size are seeded from the tile hash so each boulder looks hand-placed. */
  private drawRock(x: number, y: number, h: number): void {
    const pixi = this.PIXI;
    const cx = x * TILE_PX + TILE_PX / 2;
    const base = y * TILE_PX + TILE_PX * 0.72;
    const big = (h & 1) === 0;
    const rx = big ? 4.4 : 3.2;
    const ry = big ? 3.0 : 2.2;
    const grey = 0x8b8f96 + (h % 3) * 0x060606; // subtle tone variation
    const g = new pixi.Graphics()
      .ellipse(cx, base + ry * 0.9, rx * 1.1, ry * 0.5).fill({ color: 0x000000, alpha: 0.18 }) // ground shadow
      .ellipse(cx, base, rx, ry).fill(grey) // body
      .ellipse(cx - rx * 0.28, base - ry * 0.3, rx * 0.4, ry * 0.35).fill({ color: 0xffffff, alpha: 0.16 }); // top highlight
    if ((h % 5) === 0) g.ellipse(cx + rx * 0.2, base + ry * 0.2, rx * 0.5, ry * 0.35).fill({ color: 0x6faa5c, alpha: 0.5 }); // moss
    this.chunk(x, y).addChild(g);
  }

  /** Solid decorative obstacles authored into maps: a boulder, leafy bush or
   *  cut stump. Drawn procedurally (no atlas guessing) over the grass base. */
  private drawProp(kind: 'rock' | 'bush' | 'stump', x: number, y: number): void {
    const pixi = this.PIXI;
    const px = x * TILE_PX, py = y * TILE_PX, cx = px + TILE_PX / 2;
    const h = tileHash(x, y);
    const g = new pixi.Graphics();
    // shared ground shadow so props sit on the grass
    g.ellipse(cx, py + TILE_PX * 0.86, TILE_PX * 0.38, TILE_PX * 0.13).fill({ color: 0x000000, alpha: 0.2 });
    if (kind === 'rock') {
      const grey = 0x8f949c + (h % 3) * 0x060606;
      g.ellipse(cx, py + TILE_PX * 0.62, TILE_PX * 0.42, TILE_PX * 0.34).fill(grey)
        .ellipse(cx - 2, py + TILE_PX * 0.5, TILE_PX * 0.18, TILE_PX * 0.14).fill({ color: 0xffffff, alpha: 0.18 })
        .ellipse(cx + 2.5, py + TILE_PX * 0.68, TILE_PX * 0.2, TILE_PX * 0.16).fill({ color: 0x000000, alpha: 0.12 });
      if (h % 3 === 0) g.ellipse(cx + 2, py + TILE_PX * 0.74, TILE_PX * 0.22, TILE_PX * 0.12).fill({ color: 0x6faa5c, alpha: 0.55 });
    } else if (kind === 'bush') {
      const lo = 0x3f8a4a, hi = 0x67b85f;
      g.circle(cx - 3.5, py + TILE_PX * 0.6, 4.2).fill(lo)
        .circle(cx + 3.5, py + TILE_PX * 0.6, 4.2).fill(lo)
        .circle(cx, py + TILE_PX * 0.5, 5).fill(hi)
        .circle(cx - 1.6, py + TILE_PX * 0.44, 1.8).fill({ color: 0xffffff, alpha: 0.14 });
      if (h % 4 === 0) g.circle(cx + 2, py + TILE_PX * 0.56, 1.1).fill(0xff5d73).circle(cx - 2.5, py + TILE_PX * 0.62, 1.1).fill(0xffd166);
    } else {
      // stump: a short trunk ring with a cut top
      const bark = 0x8a5a34, top = 0xc79461;
      g.roundRect(cx - 4, py + TILE_PX * 0.5, 8, TILE_PX * 0.34, 2).fill(bark)
        .ellipse(cx, py + TILE_PX * 0.5, 4.4, 2.4).fill(top)
        .ellipse(cx, py + TILE_PX * 0.5, 2.2, 1.2).stroke({ width: 0.8, color: 0x8a5a34, alpha: 0.7 });
    }
    this.chunk(x, y).addChild(g);
  }

  /** A forage berry bush: a tinted tuft, ripe ones topped with berry dots. */
  private makeBush(x: number, y: number, ripe: boolean): PContainer {
    const pixi = this.PIXI;
    const c = new pixi.Container();
    c.x = x * TILE_PX; c.y = y * TILE_PX;
    const tuft = new pixi.Sprite(this.textures.tile('world', TALLGRASS_TUFT));
    tuft.anchor.set(0.5, 1);
    tuft.x = TILE_PX / 2;
    tuft.y = TILE_PX;
    if (!ripe) { tuft.tint = 0x9aa39a; tuft.alpha = 0.75; }
    c.addChild(tuft);
    if (ripe) {
      const berries = new pixi.Graphics()
        .circle(5, 7, 1.6).fill(0xff5d73)
        .circle(10, 5, 1.6).fill(0xff5d73)
        .circle(8, 10, 1.6).fill(0xffd166);
      c.addChild(berries);
    }
    return c;
  }

  private makeBall(x: number, y: number): PContainer {
    const pixi = this.PIXI;
    const c = new pixi.Container();
    c.x = x * TILE_PX + TILE_PX / 2; c.y = y * TILE_PX + TILE_PX / 2;
    const g = new pixi.Graphics();
    g.arc(0, 0, 4.5, Math.PI, 0).fill(0xe23b3b).arc(0, 0, 4.5, 0, Math.PI).fill(0xf4f4ff).circle(0, 0, 4.5).stroke({ width: 1, color: 0x1a1430 });
    c.addChild(g);
    return c;
  }
}
