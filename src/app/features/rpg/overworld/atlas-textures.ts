import { SHEET_IDS, SHEET_URL, type Rect, type SheetId } from './atlas';
import { makeLakeSheet, makePropSheet } from './props';
import type { Pixi, PTexture } from './pixi-types';

/** The loaded art sheets and the textures cut from them, cached per scene. */
export class AtlasTextures {
  private readonly sheets = new Map<SheetId, PTexture>();
  private readonly frames = new Map<string, PTexture>();
  /** The sheets drawn at runtime, which this class also has to free. */
  private drawn: PTexture[] = [];
  /** A trainer's sheet canvas → its source and the frames cut from it. */
  private readonly people = new Map<HTMLCanvasElement, { source: PTexture['source']; frames: Map<string, PTexture> }>();

  constructor(private readonly PIXI: Pixi) {}

  async load(): Promise<void> {
    const abs = (u: string): string => new URL(u, document.baseURI).href;
    const loaded = (await Promise.all(SHEET_IDS.map((id) => this.PIXI.Assets.load(abs(SHEET_URL[id]))))) as PTexture[];
    SHEET_IDS.forEach((id, i) => this.sheets.set(id, loaded[i]!));
    const water = this.sheets.get('water')!.source;
    const props = this.PIXI.Texture.from(makePropSheet());
    const lake = this.PIXI.Texture.from(makeLakeSheet(water.resource as CanvasImageSource, water.pixelWidth, water.pixelHeight));
    this.drawn = [props, lake];
    this.sheets.set('props', props);
    this.sheets.set('lake', lake);
    for (const t of this.sheets.values()) t.source.scaleMode = 'nearest';
  }

  /** The rectangle (sheet pixels) of a sheet. */
  rect(sheet: SheetId, x: number, y: number, w: number, h: number): PTexture {
    const key = `${sheet}:${x}:${y}:${w}:${h}`;
    let t = this.frames.get(key);
    if (!t) {
      t = new this.PIXI.Texture({ source: this.sheets.get(sheet)!.source, frame: new this.PIXI.Rectangle(x, y, w, h) });
      this.frames.set(key, t);
    }
    return t;
  }

  cut(sheet: SheetId, r: Rect): PTexture {
    return this.rect(sheet, r.x, r.y, r.w, r.h);
  }

  /** A frame of a trainer's walking sheet. */
  person(sheet: HTMLCanvasElement, r: Rect): PTexture {
    let p = this.people.get(sheet);
    if (!p) {
      p = { source: new this.PIXI.CanvasSource({ resource: sheet, scaleMode: 'nearest' }), frames: new Map() };
      this.people.set(sheet, p);
    }
    const key = `${r.x}:${r.y}`;
    let t = p.frames.get(key);
    if (!t) {
      t = new this.PIXI.Texture({ source: p.source, frame: new this.PIXI.Rectangle(r.x, r.y, r.w, r.h) });
      p.frames.set(key, t);
    }
    return t;
  }

  /** Frames and the drawn sheets; the file sheets stay in the Pixi asset cache for the next scene. */
  destroy(): void {
    for (const t of this.frames.values()) t.destroy(false);
    this.frames.clear();
    this.sheets.clear();
    for (const p of this.people.values()) {
      for (const t of p.frames.values()) t.destroy(false);
      p.source.destroy();
    }
    this.people.clear();
    for (const t of this.drawn) t.destroy(true);
    this.drawn = [];
  }
}
