import { bossOf } from '../../../game/rift/bosses';
import { FOE_STATE } from '../../../game/rift/codes';
import { ART_PX, TILE } from '../../../game/rift/fixed';
import { H, type World } from '../../../game/rift/world';
import { bossWorld, halve, playUntil } from '../boss-room.testing';
import { demoWorld } from '../demo';
import { BossShow } from './boss-show';
import type { Frame } from './frame';
import type { Moments } from './moments';
import { FakeLayer, asContainer, fakePixi, fakeSheet } from './pixi-fake';
import type { Puffs } from './puffs';
import { GLANCE } from './rift-camera';

const SCREEN = { width: 360, height: 740 };
const ZOOM = 2;

describe('BossShow', () => {
  function setUp(screen = SCREEN) {
    const top = new FakeLayer();
    const wave = vi.fn<Moments['wave']>();
    const burst = vi.fn<Puffs['burst']>();
    const show = new BossShow(
      fakePixi,
      asContainer(top),
      fakeSheet(),
      { wave } as unknown as Moments,
      { burst } as unknown as Puffs,
    );
    /** You are in the middle of the screen. */
    const draw = (w: World, { calm = false, swap = false, dt = 16, puffs = true } = {}) => {
      const frame: Frame = { dt, alpha: 0, scale: 2, calm, strong: false, swap };
      const [x, y] = [w.h[H.x]! / ART_PX, w.h[H.y]! / ART_PX];
      const left = screen.width / 2 - x * ZOOM;
      const up = screen.height / 2 - y * ZOOM;
      show.draw(w, frame, screen, ZOOM, left, up, x, y, puffs);
      return top.seen.map((s) => ({ x: left + s.x * ZOOM, y: up + s.y * ZOOM, s }));
    };
    return { show, top, wave, burst, draw };
  }

  const comes = (_: World, i: number) => i >= 0;

  function away(w: World, dx: number, dy: number): void {
    const i = bossOf(w);
    w.foe.x[i] = w.h[H.x]! + dx * TILE;
    w.foe.y[i] = w.h[H.y]! + dy * TILE;
  }

  it('points to the boss while it is out of the picture, and only then', () => {
    const { draw } = setUp();
    const w = bossWorld(0);
    expect(draw(w)).toEqual([]);
    playUntil(w, comes);
    away(w, 9, 0);
    const [arrow, sign] = draw(w);
    expect([arrow!.s.texture, sign!.s.texture]).toEqual(['boss arrow', 'sign 7']);
    expect(arrow!.s.rotation).toBeCloseTo(-0.17, 1);
    expect(arrow!.x).toBeGreaterThan(SCREEN.width - 60);
    expect(arrow!.x).toBeLessThan(SCREEN.width);
    expect(sign!.x).toBeLessThan(arrow!.x);
    away(w, 2, 0);
    expect(draw(w)).toEqual([]);
    // Behind the bars at the top nobody sees it either.
    away(w, 0, -8);
    expect(draw(w)).toHaveLength(2);
  });

  it('steps aside on a low screen, where it would lie on your head', () => {
    const { draw } = setUp({ width: 568, height: 320 });
    const w = bossWorld(0);
    playUntil(w, comes);
    away(w, 0, -8);
    const [arrow, sign] = draw(w);
    // It still points to where the boss is.
    expect(arrow!.s.rotation).toBeCloseTo(-Math.PI / 2, 1);
    for (const { x } of [arrow!, sign!]) expect(Math.abs(x - 284)).toBeGreaterThan(48);
  });

  it('shows with a sign that the boss attacks from out there', () => {
    const { draw } = setUp();
    const w = bossWorld(0);
    playUntil(w, comes);
    away(w, -9, 0);
    w.foe.state[bossOf(w)] = FOE_STATE.warning;
    expect(draw(w)[1]!.s.texture).toBe('alert');
  });

  it('beats, but stands still in calm motion', () => {
    const { draw } = setUp();
    const w = bossWorld(0);
    playUntil(w, comes);
    away(w, 9, 0);
    const sizes = (calm: boolean) =>
      new Set(Array.from({ length: 20 }, () => draw(w, { calm, dt: 40 })[0]!.s.scale.x));
    expect(sizes(false).size).toBeGreaterThan(5);
    expect(sizes(true).size).toBe(1);
  });

  it('jolts the picture when it comes, lands and changes, each time once', () => {
    const { show, wave } = setUp();
    const w = bossWorld(0);
    const jolts: number[] = [];
    const watch = () => {
      show.ticked(w);
      if (show.jolt) jolts.push(w.h[H.tick]!);
      show.jolt = null;
    };
    playUntil(w, comes, watch);
    playUntil(w, (_, i) => w.foe.state[i] === FOE_STATE.leaping, watch);
    expect(jolts).toHaveLength(1);
    playUntil(w, (_, i) => w.foe.state[i] !== FOE_STATE.leaping, watch);
    expect(jolts).toHaveLength(2);
    halve(w, bossOf(w));
    playUntil(w, (_, i) => w.foe.phase[i] === 2, watch);
    expect(jolts).toHaveLength(3);
    expect(wave).toHaveBeenCalledTimes(3);
  });

  it('throws up dust and sparks only while there is time for them', () => {
    const { show, burst, draw } = setUp();
    const w = bossWorld(0);
    playUntil(w, comes, () => show.ticked(w));
    draw(w, { puffs: false });
    draw(w);
    expect(burst).not.toHaveBeenCalled();
    halve(w, bossOf(w));
    playUntil(
      w,
      (_, i) => w.foe.phase[i] === 2,
      () => show.ticked(w),
    );
    draw(w);
    expect(burst.mock.calls.length).toBeGreaterThan(8);
    burst.mockClear();
    for (let n = 0; n < 20; n++) draw(w, { dt: 50 });
    expect(burst.mock.calls.length).toBeGreaterThan(4);
  });

  it('looks over to the rift and is back with you before anything is announced', () => {
    const { show } = setUp();
    const w = bossWorld(2);
    const [x, y] = [w.h[H.x]! / ART_PX, w.h[H.y]! / ART_PX];
    const look = (calm = false) => {
      show.look(w, { dt: 16, alpha: 0, scale: 2, calm, strong: false, swap: false }, x, y);
      return Math.hypot(show.eyeX - x, show.eyeY - y);
    };
    expect(look()).toBe(0);
    playUntil(w, () => w.h[H.tick]! >= GLANCE[1]);
    expect(look()).toBeGreaterThan(100);
    expect(look(true)).toBe(0);
    playUntil(w, (_, i) => i >= 0 && w.foe.state[i] === FOE_STATE.warning);
    expect(w.h[H.tick]!).toBeGreaterThan(GLANCE[3]);
    expect(look()).toBe(0);
  });

  it('leaves every other room alone', () => {
    const { show, draw } = setUp();
    const w = demoWorld(0, 80);
    show.ticked(w);
    const frame = { dt: 16, alpha: 0, scale: 2, calm: false, strong: false, swap: false };
    show.look(w, frame, 5, 6);
    expect([show.eyeX, show.eyeY, show.jolt]).toEqual([5, 6, null]);
    expect(draw(w)).toEqual([]);
  });
});
