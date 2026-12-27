/**
 * The Pokémon of a zone on one canvas: each picture, its white shape for the flash of a hit, and the
 * picture once more with a line around it for strong outlines.
 */
import { ICONS } from '../../../core/ui/icon/icons.data';
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import { spriteUrl } from '../../../core/utils/dex';
import type { PokemonType } from '../../../core/utils/type-chart';
import type { Pixi, PTexture } from '../../rpg/overworld/pixi-types';
import { SheetTextures, newCanvas } from './sheet-textures';

/** Pictures that take longer are replaced by a drawn figure until they arrive. */
const PATIENCE_MS = 4000;
/** Side of the remote sprites. */
const SPRITE = 96;
/** Width of the light and of the dark line, in pixels of the picture. */
const LINE = 2;
/** So far the outlined picture reaches beyond the plain one on each side. */
const OUTLINE = 2 * LINE;
/** Room around every picture, so that no neighbour shows at its edge. */
const GAP = OUTLINE + 1;
const CELL = SPRITE + 2 * GAP;
const COLUMNS = 9;
/** Pictures of each Pokémon. */
const EACH = 3;
/** Longest side of an ordinary figure; the three bosses keep their full size. */
const LONGEST = 48;
const BOSSES: ReadonlySet<number> = new Set([143, 208, 487]);

export interface Figure {
  readonly body: PTexture;
  /** The same shape in plain white. */
  readonly white: PTexture;
  /** With a light and a dark line around it, which reach beyond `body` on every side. */
  readonly outlined: PTexture;
  /** Where the feet of `body` are in the height of `outlined`, 0 to 1. */
  readonly feet: number;
  /** A drawn stand-in, which needs the sign of its kind beside it. */
  readonly standIn: boolean;
}

function picture(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // Without this the canvas could not be read or sent to the GPU.
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`no picture: ${src.slice(0, 80)}`));
    img.src = src;
  });
}

/** The part of the picture that is not empty. */
function contentOf(img: HTMLImageElement): { x: number; y: number; w: number; h: number } {
  const [canvas, g] = newCanvas(img.naturalWidth, img.naturalHeight);
  g.drawImage(img, 0, 0);
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
  let [left, top, right, bottom] = [canvas.width, canvas.height, 0, 0];
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      if (data[(y * canvas.width + x) * 4 + 3]! < 16) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y + 1);
    }
  }
  if (right <= left) throw new Error('empty picture');
  return { x: left, y: top, w: right - left, h: bottom - top };
}

/** A round figure in the colour of its type, with the sign of the type on it. */
async function drawStandIn(type: PokemonType): Promise<HTMLCanvasElement> {
  const color = getComputedStyle(document.documentElement).getPropertyValue(`--type-${type}`);
  const [canvas, g] = newCanvas(44, 42);
  g.beginPath();
  g.ellipse(22, 22, 20, 18, 0, 0, Math.PI * 2);
  g.fillStyle = color.trim() || '#9099a1';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = '#14101f';
  g.stroke();
  g.fillStyle = '#ffffff';
  for (const x of [14, 30]) g.fillRect(x - 3, 9, 6, 7);
  g.fillStyle = '#14101f';
  for (const x of [13, 29]) g.fillRect(x - 1, 11, 3, 5);
  const svg = (width: number, stroke: string): string =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="-2 -2 28 28" fill="none" ` +
    `stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">` +
    `${ICONS[TYPE_ICONS[type]]}</svg>`;
  for (const layer of [svg(6, '#14101f'), svg(2.5, '#ffffff')]) {
    // The sign is an extra: the figure is good enough without it.
    const sign = await picture(`data:image/svg+xml,${encodeURIComponent(layer)}`).catch(() => null);
    if (sign) g.drawImage(sign, 12, 18, 20, 20);
  }
  return canvas;
}

/** Draws `shape` around (x, y) in every direction, so that it grows by `by` pixels. */
function spread(
  g: CanvasRenderingContext2D,
  shape: HTMLCanvasElement,
  x: number,
  y: number,
  by: number,
): void {
  for (let turn = 0; turn < 16; turn++) {
    const angle = (turn / 16) * Math.PI * 2;
    g.drawImage(shape, x + Math.round(Math.cos(angle) * by), y + Math.round(Math.sin(angle) * by));
  }
}

/** The shape of a picture in one colour. */
function shapeOf(art: HTMLCanvasElement, color: string): HTMLCanvasElement {
  const [shape, g] = newCanvas(art.width, art.height);
  g.drawImage(art, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color;
  g.fillRect(0, 0, art.width, art.height);
  return shape;
}

export class FigureAtlas {
  private readonly figures = new Map<number, Figure>();
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly sheet: SheetTextures;
  private gone = false;

  constructor(
    PIXI: Pixi,
    private readonly species: readonly number[],
    private readonly typeOf: (species: number) => PokemonType,
  ) {
    const rows = Math.ceil((species.length * EACH) / COLUMNS);
    [this.canvas, this.g] = newCanvas(COLUMNS * CELL, Math.max(1, rows) * CELL);
    this.sheet = new SheetTextures(PIXI, this.canvas, 'nearest');
  }

  /** Done when everybody has a picture or a stand-in; late pictures still replace theirs. */
  async load(): Promise<void> {
    const jobs = this.species.map(async (id) => {
      try {
        this.paintSprite(id, await picture(spriteUrl(id)));
      } catch {
        await this.paintStandIn(id);
      }
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const patience = new Promise((resolve) => (timer = setTimeout(resolve, PATIENCE_MS)));
    await Promise.race([Promise.all(jobs), patience]);
    clearTimeout(timer);
    await Promise.all(this.species.map((id) => this.paintStandIn(id)));
  }

  get(species: number): Figure | undefined {
    return this.figures.get(species);
  }

  destroy(): void {
    this.gone = true;
    this.sheet.destroy();
  }

  private paintSprite(id: number, img: HTMLImageElement): void {
    const { x, y, w, h } = contentOf(img);
    const shrink = BOSSES.has(id) ? 1 : Math.min(1, LONGEST / Math.max(w, h));
    const [canvas, g] = newCanvas(Math.round(w * shrink), Math.round(h * shrink));
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
    this.paint(id, canvas, false);
  }

  private async paintStandIn(id: number): Promise<void> {
    if (this.figures.has(id)) return;
    const drawn = await drawStandIn(this.typeOf(id));
    // The picture may have arrived in the meantime.
    if (!this.figures.has(id)) this.paint(id, drawn, true);
  }

  private paint(id: number, art: HTMLCanvasElement, standIn: boolean): void {
    if (this.gone) return;
    const at = this.species.indexOf(id) * EACH;
    const { width: w, height: h } = art;
    const place = (cell: number) =>
      [(cell % COLUMNS) * CELL + GAP, Math.floor(cell / COLUMNS) * CELL + GAP] as const;
    const [x, y] = place(at);
    const [whiteX, whiteY] = place(at + 1);
    const [lineX, lineY] = place(at + 2);
    const { g } = this;
    for (let n = 0; n < EACH; n++) {
      const [cx, cy] = place(at + n);
      g.clearRect(cx - GAP, cy - GAP, CELL, CELL);
    }
    g.drawImage(art, x, y);
    const white = shapeOf(art, '#ffffff');
    g.drawImage(white, whiteX, whiteY);
    spread(g, shapeOf(art, '#14101f'), lineX, lineY, OUTLINE);
    spread(g, white, lineX, lineY, LINE);
    g.drawImage(art, lineX, lineY);
    this.sheet.refresh();
    this.figures.set(id, {
      body: this.sheet.cut(x, y, w, h),
      white: this.sheet.cut(whiteX, whiteY, w, h),
      outlined: this.sheet.cut(lineX - OUTLINE, lineY - OUTLINE, w + 2 * OUTLINE, h + 2 * OUTLINE),
      feet: (h + OUTLINE) / (h + 2 * OUTLINE),
      standIn,
    });
  }
}
