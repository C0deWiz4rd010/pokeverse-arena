import { EV, YOU, emit } from '../../../game/rift/events';
import { H, KIND, addFoe, type World } from '../../../game/rift/world';
import { demoWorld } from '../demo';
import type { Frame } from './frame';
import { CALM_GAP_MS, Moments } from './moments';
import { FakeLayer, asContainer, fakePixi, fakeSheet } from './pixi-fake';

describe('Moments', () => {
  function setUp() {
    const [effects, top] = [new FakeLayer(), new FakeLayer()];
    const layers = { effects: asContainer(effects), top: asContainer(top) };
    const w = demoWorld(0, 0);
    addFoe(w, KIND.guard, 74, w.h[H.x]! + 2048, w.h[H.y]!, 100);
    return { moments: new Moments(fakePixi, layers, fakeSheet()), effects, top, w };
  }

  function tick(
    moments: Moments,
    w: World,
    ...events: [code: number, who: number, value: number][]
  ) {
    w.evN = 0;
    for (const [code, who, value] of events) emit(w, code, who, value);
    moments.ticked(w);
  }
  const frame = (dt: number, calm = false): Frame => ({
    dt,
    alpha: 1,
    scale: 2,
    calm,
    strong: false,
    swap: false,
  });

  it('tells the figures what a guard and a shield took, for one picture', () => {
    const { moments, w } = setUp();
    tick(
      moments,
      w,
      [EV.guard, 0, 0],
      [EV.block, 0, 7],
      [EV.block, 0, 5],
      [EV.warn, 0, KIND.guard],
    );
    expect([moments.guarded[0], moments.blocked[0], moments.warned[0]]).toEqual([1, 12, 0]);
    moments.draw(frame(16), 0, 0);
    expect([moments.guarded[0], moments.blocked[0], moments.warned[0]]).toEqual([0, 0, 16]);
  });

  it('sends a ring over the floor for a boss, which keeps one size in calm motion', () => {
    const sizesOf = (calm: boolean) => {
      const { moments, effects } = setUp();
      moments.wave(10, 20, 8);
      const sizes = new Set<number>();
      for (let n = 0; n < 10; n++) {
        moments.draw(frame(40, calm), 0, 0);
        expect(effects.names).toEqual(['halo']);
        sizes.add(effects.seen[0]!.scale.x);
      }
      for (let n = 0; n < 5; n++) moments.draw(frame(40, calm), 0, 0);
      expect(effects.seen).toEqual([]);
      return sizes.size;
    };
    expect(sizesOf(false)).toBe(10);
    expect(sizesOf(true)).toBe(1);
  });

  it('shows a spark on the side that looks at you, at most three times a second', () => {
    const { moments, effects, w } = setUp();
    let sparks = 0;
    let lit = false;
    for (let ms = 0; ms < 3000; ms += 50) {
      tick(moments, w, [EV.guard, 0, 0]);
      moments.draw(frame(50), 0, 0);
      const now = effects.seen.length > 0;
      if (now && !lit) sparks++;
      lit = now;
      for (const s of effects.seen) {
        expect(s.texture).toBe('guard');
        expect(s.x).toBeLessThan(w.foe.x[0]! / 64);
        expect(s.x).toBeGreaterThan(w.h[H.x]! / 64);
      }
    }
    expect(CALM_GAP_MS).toBeGreaterThan(1000 / 3);
    expect(sparks).toBeGreaterThan(5);
    expect(sparks).toBeLessThanOrEqual(9);
  });

  it('counts the waves over your head and takes the signs away again', () => {
    const { moments, top, w } = setUp();
    const room = { ...w.room, waves: [{ foes: [] }, { foes: [] }, { foes: [] }] };
    tick(moments, { ...w, room, evN: 0 }, [EV.wave, YOU, 2]);
    moments.draw(frame(16), 100, 50);
    expect(top.names).toEqual(['wave 1', 'wave 1', 'wave 0']);
    expect(top.seen[1]!.x).toBe(100);
    expect(top.seen[1]!.y).toBeLessThan(50);
    for (let n = 0; n < 40; n++) moments.draw(frame(50), 100, 50);
    expect(top.seen).toEqual([]);
  });

  it('marks a cleared room, and a new one forgets it', () => {
    const { moments, top, effects, w } = setUp();
    // The last wave has only just begun: its signs make room.
    tick(moments, { ...w, room: { ...w.room, waves: [{ foes: [] }] } }, [EV.wave, YOU, 1]);
    moments.draw(frame(16), 100, 50);
    expect(top.names).toEqual(['wave 1']);
    tick(moments, w, [EV.cleared, YOU, 0]);
    moments.draw(frame(16), 100, 50);
    expect([top.names, effects.names]).toEqual([['tick'], ['halo']]);
    moments.clear();
    moments.draw(frame(16), 100, 50);
    expect([top.seen, effects.seen]).toEqual([[], []]);
  });

  it.each([
    ['perfect dodge', EV.perfect],
    ['Focus Sash', EV.sash],
    ['second life', EV.revive],
  ])('shows a ring around you for a %s, which stands still in calm motion', (_, code) => {
    const { moments, effects, w } = setUp();
    tick(moments, w, [code, YOU, 0]);
    const ring = () => effects.seen.find((s) => s.texture === 'halo')!;
    moments.draw(frame(50), 0, 0);
    const before = ring().scale.x;
    moments.draw(frame(50), 0, 0);
    expect(ring().scale.x).toBeGreaterThan(before);
    moments.draw(frame(50, true), 0, 0);
    const [size, alpha] = [ring().scale.x, ring().alpha];
    moments.draw(frame(50, true), 0, 0);
    expect([ring().scale.x, ring().alpha]).toEqual([size, alpha]);
  });
});
