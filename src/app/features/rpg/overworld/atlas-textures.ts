import {
  CHAR_SHEETS,
  CHAR_WALK_FRAMES,
  SHEET_URL,
  charFrameRect,
  charSheetUrl,
  frameRect,
  type Sheet,
} from './atlas';
import type { Direction } from '../../../game/rpg/rpg-types';
import type { Pixi, PTexture } from './pixi-types';

/** The loaded art sheets and the frame textures cut from them, cached per scene. */
export class AtlasTextures {
  private sheets: Record<Sheet, PTexture | null> = { world: null, interior: null, wall: null };
  /** Character walk sheets (4 direction columns × walk-frame rows). */
  private readonly charBases = new Map<string, PTexture>();
  private readonly frames = new Map<string, PTexture>();
  private readonly walkFrames = new Map<string, Record<Direction, PTexture[]>>();

  constructor(private readonly PIXI: Pixi) {}

  async load(): Promise<void> {
    const pixi = this.PIXI;
    const abs = (u: string): string => new URL(u, document.baseURI).href;
    const keys = Object.keys(CHAR_SHEETS);
    const [world, interior, wall, ...chars] = (await Promise.all([
      pixi.Assets.load(abs(SHEET_URL.world)),
      pixi.Assets.load(abs(SHEET_URL.interior)),
      pixi.Assets.load(abs(SHEET_URL.wall)),
      ...keys.map((k) => pixi.Assets.load(abs(charSheetUrl(k)))),
    ])) as [PTexture, PTexture, PTexture, ...PTexture[]];
    for (const t of [world, interior, wall, ...chars]) t.source.scaleMode = 'nearest';
    this.sheets = { world, interior, wall };
    keys.forEach((k, idx) => this.charBases.set(k, chars[idx]!));
  }

  hasChar(key: string): boolean {
    return this.charBases.has(key);
  }

  tile(sheet: Sheet, i: number): PTexture {
    const key = `${sheet}:${i}`;
    let t = this.frames.get(key);
    if (!t) {
      const r = frameRect(sheet, i);
      t = new this.PIXI.Texture({ source: this.sheets[sheet]!.source, frame: new this.PIXI.Rectangle(r.x, r.y, r.w, r.h) });
      this.frames.set(key, t);
    }
    return t;
  }

  /** Walk-frame texture of a character sheet (direction column × frame row). */
  char(key: string, dir: Direction, frame: number): PTexture {
    let byDir = this.walkFrames.get(key);
    if (!byDir) {
      byDir = { down: [], up: [], left: [], right: [] };
      this.walkFrames.set(key, byDir);
    }
    const i = frame % CHAR_WALK_FRAMES;
    let t = byDir[dir][i];
    if (!t) {
      const base = this.charBases.get(key) ?? this.charBases.get('boy')!;
      const r = charFrameRect(dir, i);
      t = new this.PIXI.Texture({ source: base.source, frame: new this.PIXI.Rectangle(r.x, r.y, r.w, r.h) });
      byDir[dir][i] = t;
      this.frames.set(`char:${key}:${dir}:${i}`, t);
    }
    return t;
  }

  /** Frames only: the sheets stay in the Pixi asset cache for the next scene. */
  destroy(): void {
    for (const t of this.frames.values()) t.destroy(false);
    this.frames.clear();
    this.walkFrames.clear();
  }
}
