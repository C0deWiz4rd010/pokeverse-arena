import {
  ARROW,
  GLANCE,
  SIGN,
  cameraAxis,
  eyeLevel,
  glanceOf,
  isBelowBars,
  pointerTo,
  topOf,
  wayToEdge,
  zoomFor,
} from './rift-camera';

describe('the camera', () => {
  it('uses whole steps, so that ten tiles fit the smallest phone', () => {
    expect([320, 375, 480, 800, 2000].map((side) => zoomFor(side, 3000))).toEqual([2, 2, 3, 4, 4]);
    expect(zoomFor(844, 390)).toBe(2);
    expect(zoomFor(100, 100)).toBe(2);
  });

  it('holds you above the thumbs on an upright phone', () => {
    expect(eyeLevel(375, 812)).toBe(0.4);
    expect(eyeLevel(844, 390)).toBe(0.5);
  });

  it('follows you, but not past the scenery', () => {
    const axis = (focus: number) => cameraAxis(focus, 100, 200, 2, -20, 220);
    expect(axis(100)).toBe(-100);
    expect(axis(0)).toBe(40);
    expect(axis(200)).toBe(-240);
  });

  it('puts scenery that is smaller than the screen in the middle', () => {
    // 100 art pixels at zoom 2 on 400 screen pixels leave 100 on each side.
    expect(cameraAxis(10, 200, 400, 2, 0, 100)).toBe(100);
    expect(cameraAxis(90, 200, 400, 2, 0, 100)).toBe(100);
  });
});

describe('the glance at the rift of a boss', () => {
  it('goes there, stays and comes back', () => {
    const [go, there, back, over] = GLANCE;
    expect([0, go, over, over + 50].map(glanceOf)).toEqual([0, 0, 0, 0]);
    expect([there, 60, back].map(glanceOf)).toEqual([1, 1, 1]);
    const half = glanceOf((go + there) / 2);
    expect(half).toBeCloseTo(0.5);
  });
});

describe('the arrow to a boss out of the picture', () => {
  const at = (dx: number, dy: number, width: number, height: number) => {
    const [x, y] = [width / 2, height * eyeLevel(width, height)];
    const way = wayToEdge(x, y, dx, dy, width, height);
    return [Math.round(x + dx * way), Math.round(y + dy * way)] as const;
  };

  it.each([
    [320, 640],
    [360, 740],
    [568, 320],
    [1280, 800],
  ])('keeps clear of the edge, the bars and the buttons at %i × %i', (width, height) => {
    for (let n = 0; n < 72; n++) {
      const turn = (n / 72) * Math.PI * 2;
      const [x, y] = at(Math.cos(turn) * 3000, Math.sin(turn) * 3000, width, height);
      expect(x).toBeGreaterThanOrEqual(23);
      expect(x).toBeLessThanOrEqual(width - 23);
      expect(y).toBeGreaterThanOrEqual(topOf(width, height));
      expect(y).toBeLessThanOrEqual(height - 23);
      // The round buttons begin 170 × 208 px from the corner.
      expect(x > width - 170 - 20 && y > height - 208 - 20).toBe(false);
      if (width > height && x < 260) expect(y).toBeGreaterThan(90);
    }
  });

  it('stands at the boss itself when that is nearer', () => {
    expect(at(0, 40, 360, 740)).toEqual([180, 336]);
  });

  it('stays with you when you are among the buttons', () => {
    expect(wayToEdge(340, 700, 0, 500, 360, 740)).toBeLessThan(0.05);
  });

  it.each([
    [320, 640],
    [360, 740],
    [568, 320],
    [640, 360],
    [667, 375],
    [844, 390],
    [1280, 800],
  ])('covers neither you nor the bars with its sign, at %i × %i', (width, height) => {
    const zoom = zoomFor(width, height);
    const [x, y] = [width / 2, height * eyeLevel(width, height)];
    for (let n = 0; n < 72; n++) {
      const turn = (n / 72) * Math.PI * 2;
      const to = pointerTo(x, y, Math.cos(turn) * 3000, Math.sin(turn) * 3000, width, height, zoom);
      const where = `turn ${n}: ${Object.values(to).map(Math.round).join()}`;
      for (const [px, py, size] of [
        [to.x, to.y, ARROW],
        [to.signX, to.signY, SIGN],
      ] as const) {
        // You with the tag over your head: 26 pixels to each side, 68 up and 6 down at zoom 2.
        const besideYou = Math.abs(px - x) - size / 2 >= 13 * zoom;
        const above = py + size / 2 <= y - 32 * zoom;
        expect(besideYou || above || py - size / 2 >= y + 3 * zoom, where).toBe(true);
        expect(py - size / 2, where).toBeGreaterThanOrEqual(width > height ? 52 : 118);
        if (width > height && px - size / 2 < 280) {
          expect(py - size / 2, where).toBeGreaterThanOrEqual(74);
        }
      }
    }
  });

  it('is the mirror image when both sides are swapped', () => {
    for (let n = 0; n < 24; n++) {
      const turn = (n / 24) * Math.PI * 2;
      const [dx, dy] = [Math.cos(turn) * 3000, Math.sin(turn) * 3000];
      const plain = pointerTo(300, 160, dx, dy, 568, 320, 2);
      const swapped = pointerTo(268, 160, -dx, dy, 568, 320, 2, true);
      expect(swapped.x).toBeCloseTo(568 - plain.x);
      expect(swapped.signX).toBeCloseTo(568 - plain.signX);
      expect([swapped.y, swapped.signY]).toEqual([plain.y, plain.signY]);
    }
  });

  it('is not needed while the feet of the boss can be seen on a low screen', () => {
    expect([50, 60, 100].map((feet) => isBelowBars(feet, 568, 320))).toEqual([false, true, true]);
    // Upright three bars hang there, and a boss that only shows its feet is easily missed.
    expect([120, 147, 150].map((feet) => isBelowBars(feet, 360, 740))).toEqual([
      false,
      false,
      true,
    ]);
  });
});
