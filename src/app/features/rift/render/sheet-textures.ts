import type { Pixi, PTexture } from '../../rpg/overworld/pixi-types';

/** The textures cut from one canvas. All sprites that use the same canvas are drawn in one go. */
export class SheetTextures {
  private readonly source: PTexture['source'];
  private readonly cuts: PTexture[] = [];

  constructor(
    private readonly PIXI: Pixi,
    canvas: HTMLCanvasElement,
    scaleMode: 'nearest' | 'linear',
  ) {
    this.source = new PIXI.CanvasSource({ resource: canvas, scaleMode });
  }

  cut(x: number, y: number, w: number, h: number): PTexture {
    const { PIXI, source } = this;
    const texture = new PIXI.Texture({ source, frame: new PIXI.Rectangle(x, y, w, h) });
    this.cuts.push(texture);
    return texture;
  }

  /** The canvas has been painted on again. */
  refresh(): void {
    this.source.update();
  }

  destroy(): void {
    for (const cut of this.cuts) cut.destroy(false);
    this.source.destroy();
  }
}

export function newCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no 2d canvas');
  return [canvas, g];
}
