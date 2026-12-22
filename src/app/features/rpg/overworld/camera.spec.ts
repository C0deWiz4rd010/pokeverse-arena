import { describe, expect, it } from 'vitest';
import { TILE_PX } from './atlas';
import { Camera } from './camera';

describe('Camera', () => {
  it('zooms to about thirteen tiles of height, never below 2x', () => {
    const camera = new Camera();
    camera.fit(13 * TILE_PX * 4);
    expect(camera.zoom).toBe(4);
    camera.fit(100);
    expect(camera.zoom).toBe(2);
  });

  it('keeps the walker centred and reports the visible tiles with a margin', () => {
    const camera = new Camera();
    camera.zoom = 2;
    const { x, y, view } = camera.follow(10, 6, 640, 480, 0);
    expect(x + 10.5 * TILE_PX * 2).toBe(320);
    expect(y + 6.5 * TILE_PX * 2).toBe(240);
    expect(view.left).toBeCloseTo(10.5 - 10 - 1);
    expect(view.right).toBeCloseTo(10.5 + 10 + 1);
    expect(view.top).toBeCloseTo(6.5 - 7.5 - 1);
    expect(view.bottom).toBeCloseTo(6.5 + 7.5 + 1);
  });

  it('shakes only for the given time', () => {
    const camera = new Camera(() => 1);
    const still = camera.follow(0, 0, 100, 100, 0);
    camera.shake(5, 240, 1000);
    expect(camera.follow(0, 0, 100, 100, 1100).x).toBe(still.x + 5);
    expect(camera.follow(0, 0, 100, 100, 1240).x).toBe(still.x);
  });
});
