import { TILE_PX } from './atlas';

/** The visible part of the map in tiles (with a one-tile margin), for culling. */
export interface ViewRect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

export interface CameraFrame {
  /** Screen position of the world's origin. */
  readonly x: number;
  readonly y: number;
  readonly view: ViewRect;
}

/** Follow camera of the overworld: keeps the walker centred, picks the zoom and shakes. */
export class Camera {
  zoom = 3;
  private shakeUntil = 0;
  private shakeMag = 0;

  constructor(private readonly random: () => number = Math.random) {}

  /** ~13 tiles tall in view. */
  fit(height: number): void {
    this.zoom = Math.max(2, Math.round(height / (13 * TILE_PX)));
  }

  shake(mag: number, ms: number, now: number): void {
    this.shakeMag = mag;
    this.shakeUntil = now + ms;
  }

  /** Centre tile position (tx, ty) on a `width` × `height` screen. */
  follow(tx: number, ty: number, width: number, height: number, now: number): CameraFrame {
    let sx = 0, sy = 0;
    if (now < this.shakeUntil) {
      sx = (this.random() - 0.5) * this.shakeMag * 2;
      sy = (this.random() - 0.5) * this.shakeMag * 2;
    }
    const x = Math.round(width / 2 - (tx + 0.5) * TILE_PX * this.zoom + sx);
    const y = Math.round(height / 2 - (ty + 0.5) * TILE_PX * this.zoom + sy);
    const z = this.zoom * TILE_PX;
    return { x, y, view: { left: -x / z - 1, top: -y / z - 1, right: (width - x) / z + 1, bottom: (height - y) / z + 1 } };
  }
}
