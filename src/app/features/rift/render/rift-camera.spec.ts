import { cameraAxis, eyeLevel, zoomFor } from './rift-camera';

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
