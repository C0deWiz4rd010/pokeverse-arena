import { ELITE, FOE_STATE } from '../../../game/rift/codes';
import { FOE_CAP, H, KIND, addFoe, type World } from '../../../game/rift/world';
import { bossWorld, halve, playUntil } from '../boss-room.testing';
import { demoWorld } from '../demo';
import { BAR_CUT } from './effect-sheet';
import type { FigureAtlas } from './figure-atlas';
import { Figures } from './figures';
import type { Frame } from './frame';
import { Moments } from './moments';
import type { Numbers } from './numbers';
import { FakeLayer, asContainer, fakePixi, fakeSheet } from './pixi-fake';
import type { Puffs } from './puffs';

const HERO_BODY = { width: 48, height: 48, name: 'hero' };

describe('Figures', () => {
  function setUp() {
    const layers = {
      shadows: new FakeLayer(),
      bodies: new FakeLayer(),
      front: new FakeLayer(),
      signs: new FakeLayer(),
      top: new FakeLayer(),
    };
    const show = vi.fn<Numbers['show']>();
    const sheet = fakeSheet();
    const figures = new Figures(
      fakePixi,
      {
        shadows: asContainer(layers.shadows),
        bodies: asContainer(layers.bodies),
        front: asContainer(layers.front),
        signs: asContainer(layers.signs),
        top: asContainer(layers.top),
      },
      sheet,
      { show } as unknown as Numbers,
      { burst: () => {} } as unknown as Puffs,
    );
    const effects = asContainer(new FakeLayer());
    const moments = new Moments(fakePixi, { effects, top: effects }, sheet);
    const known = new Map<number, object>([[25, HERO_BODY]]);
    figures.atlas = {
      get: (id: number) => {
        const body = known.get(id) ?? { width: 96, height: 96, name: 'foe' };
        return { body, white: 'white', outlined: 'outlined', feet: 0.96, standIn: false };
      },
    } as unknown as FigureAtlas;
    const aiming = new Int16Array(FOE_CAP);
    const draw = (w: World, { calm = false, strong = false, dt = 16 } = {}) => {
      const frame: Frame = { dt, alpha: 1, scale: 2, calm, strong, swap: false };
      figures.draw(w, frame, aiming, moments, true, false);
      moments.draw(frame, 0, 0);
    };
    return { figures, layers, show, moments, aiming, draw };
  }

  /** You behind a boss. */
  function behindBoss(): World {
    const w = demoWorld(0, 0);
    addFoe(w, KIND.snorlax, 143, w.h[H.x]!, w.h[H.y]! + 600, 100);
    return w;
  }

  it.each([false, true])('shows you over whoever stands in front of you, calm: %s', (calm) => {
    const { layers, draw } = setUp();
    draw(behindBoss(), { calm });
    const bodies = layers.bodies.seen;
    // The boss covers you in the crowd ...
    expect(bodies.map((s) => (s.texture as { name: string }).name)).toEqual(['hero', 'foe']);
    // ... so you and your rim are there again above it, in the very same place.
    const [again, rim] = layers.front.seen;
    expect(again!.texture).toBe(HERO_BODY);
    expect(again!.position).toEqual(bodies[0]!.position);
    expect(again!.scale).toEqual(bodies[0]!.scale);
    expect(again!.alpha).toBeLessThan(1);
    expect(rim!.texture).toBe('rim');
    expect(rim!.position).toEqual(layers.shadows.seen[0]!.position);
  });

  it('lifts a boss off the ground in its leap, but not its shadow', () => {
    const { layers, draw } = setUp();
    const w = bossWorld(0);
    playUntil(w, (_, i) => i >= 0 && w.foe.state[i] === FOE_STATE.leaping && w.foe.t[i] === 12);
    draw(w, { calm: true });
    const body = layers.bodies.seen.find((s) => (s.texture as { name: string }).name === 'foe')!;
    const shadow = layers.shadows.seen.find((s) => Math.abs(s.x - body.x) < 1)!;
    const calm = shadow.y - body.y;
    expect(calm).toBeGreaterThan(5);
    draw(w);
    expect(shadow.y - body.y).toBeGreaterThan(calm + 20);
  });

  it('lets a boss grow when it comes, and gives it another colour in its second phase', () => {
    const { layers, draw } = setUp();
    const w = bossWorld(1);
    playUntil(w, (_, i) => i >= 0);
    const i = w.foe.kind.findIndex(Boolean);
    const size = () =>
      layers.bodies.seen.find((s) => (s.texture as { name: string }).name === 'foe')!;
    draw(w);
    const first = size().scale.y;
    for (let n = 0; n < 40; n++) draw(w);
    expect(size().scale.y).toBeGreaterThan(first * 2);
    expect(size().tint).toBe(0xffffff);
    halve(w, i);
    playUntil(w, () => w.foe.phase[i] === 2);
    for (let n = 0; n < 40; n++) draw(w);
    expect(size().tint).not.toBe(0xffffff);
  });

  it('marks you with an arrow over your head that nobody else has', () => {
    const { layers, draw } = setUp();
    draw(behindBoss());
    const [arrow, ...more] = layers.top.seen;
    expect(more).toEqual([]);
    expect(arrow!.texture).toBe('arrow');
    expect(arrow!.x).toBe(layers.bodies.seen[0]!.x);
    expect(arrow!.y).toBeLessThan(layers.bodies.seen[0]!.y - 20);
  });

  it('draws lines around everybody and names every kind of foe, if you want strong outlines', () => {
    const { layers, draw } = setUp();
    const w = withFoe(0);
    draw(w);
    const feet = layers.bodies.seen.map((s) => s.position.y);
    draw(w, { strong: true });
    expect(layers.bodies.names).toEqual(['outlined', 'outlined']);
    // The line reaches below the feet; these stay on the ground, also in the picture over the crowd.
    expect(layers.bodies.seen.map((s) => s.position.y)).toEqual(feet);
    expect(layers.bodies.seen[0]!.anchor.y).toBe(0.96);
    expect(layers.front.seen[0]!.anchor.y).toBe(0.96);
    expect(layers.signs.names).toEqual([`sign ${KIND.guard}`]);
    expect(layers.shadows.names).toContain('strong spot');
    expect([layers.front.names[1], ...layers.top.names]).toEqual(['strong rim', 'strong arrow']);
    // And back again, because it can be switched at any time.
    draw(w);
    expect(layers.bodies.names).not.toContain('outlined');
    expect(layers.bodies.seen[0]!.anchor.y).toBe(1);
    expect(layers.signs.seen).toEqual([]);
    expect(layers.top.names).toEqual(['arrow']);
  });

  it('still flashes in one plain white with strong outlines', () => {
    const { layers, draw } = setUp();
    const w = withFoe(0);
    draw(w, { strong: true });
    w.foe.hp[0] = 150;
    draw(w, { strong: true });
    const foe = layers.bodies.seen.find((s) => s.texture === 'white')!;
    expect(foe.anchor.y).toBe(1);
  });

  it('shows nothing of you while there is no picture of you', () => {
    const { figures, layers, draw } = setUp();
    draw(behindBoss());
    figures.atlas = { get: () => undefined } as unknown as FigureAtlas;
    draw(behindBoss());
    expect(Object.values(layers).flatMap((layer) => layer.seen)).toEqual([]);
  });

  /** One foe beside you; it stands first in the pile. */
  function withFoe(elite: number, shield = 0): World {
    const w = demoWorld(0, 0);
    addFoe(w, KIND.guard, 74, w.h[H.x]! + 2048, w.h[H.y]!, 200);
    w.foe.elite[0] = elite;
    w.foe.shield[0] = shield;
    return w;
  }

  it('makes an elite larger and gives every sort a sign of its own, with its HP', () => {
    const plain = setUp();
    plain.draw(withFoe(0));
    expect(plain.layers.signs.seen).toEqual([]);
    const size = plain.layers.bodies.seen[0]!.scale.y;
    const signs = Object.values(ELITE).map((elite) => {
      const { layers, draw } = setUp();
      draw(withFoe(elite));
      expect(layers.bodies.seen[0]!.scale.y).toBeGreaterThan(size);
      return layers.signs.names;
    });
    expect(signs).toEqual([1, 2, 3].map((n) => ['bar', 'bar', `elite ${n}`]));
  });

  it('shrinks the shield of an elite with every hit and takes it away when it breaks', () => {
    const { layers, draw } = setUp();
    const w = withFoe(ELITE.shield, 60);
    /** The second of each pair of bars is the filled one; the shield comes first. */
    const bars = () => {
      draw(w);
      return layers.signs.seen.filter((s) => s.texture === 'bar').map((s) => s.scale.x);
    };
    expect(bars()).toHaveLength(4);
    expect(layers.signs.names).toContain('bubble');
    const [, whole, , hp] = bars();
    // Both are full, whatever they are worth.
    expect(whole).toBeCloseTo(hp!);
    w.foe.shield[0] = 30;
    expect(bars()[1]).toBeCloseTo(whole! / 2);
    w.foe.shield[0] = 0;
    w.foe.hp[0] = 100;
    expect(bars()).toHaveLength(2);
    expect(bars()[1]).toBeCloseTo(hp! / 2);
    expect(layers.signs.names).not.toContain('bubble');
    w.foe.kind[0] = 0;
    draw(w);
    expect(layers.signs.seen).toEqual([]);
  });

  it('takes the shield of an elite in a new room for a full one', () => {
    const { figures, layers, draw } = setUp();
    const shield = () => layers.signs.seen.filter((s) => s.texture === 'bar')[1]!.scale.x;
    const before = withFoe(ELITE.shield, 600);
    draw(before);
    const full = shield();
    // The same place and the same number, but somebody else.
    const after = withFoe(ELITE.shield, 200);
    expect(after.foe.id[0]).toBe(before.foe.id[0]);
    figures.clear();
    expect(layers.signs.seen).toEqual([]);
    draw(after);
    expect(shield()).toBeCloseTo(full);
  });

  it('shows a hit on the front of a guard and on a shield in smaller numbers', () => {
    const { draw, show, moments } = setUp();
    const w = withFoe(0);
    draw(w);
    const hit = (hp: number) => {
      show.mockClear();
      w.foe.hp[0] = hp;
      draw(w);
      return show.mock.calls.map(([, , amount, yours, small]) => [amount, yours, small]);
    };
    expect(hit(180)).toEqual([[20, false, false]]);
    moments.guarded[0] = 1;
    expect(hit(172)).toEqual([[8, false, true]]);
    moments.blocked[0] = 15;
    expect(hit(172)).toEqual([[15, false, true]]);
    expect(hit(172)).toEqual([]);
  });

  it('never flashes more than three times a second, and not at all in calm motion', () => {
    for (const calm of [false, true]) {
      const { layers, draw } = setUp();
      const w = withFoe(0);
      draw(w);
      let flashes = 0;
      let white = false;
      // A hit in every picture, for two seconds.
      for (let ms = 0; ms < 2000; ms += 20) {
        w.foe.hp[0] = w.foe.hp[0]! - 1;
        draw(w, { calm, dt: 20 });
        const now = layers.bodies.seen[0]!.texture === 'white';
        if (now && !white) flashes++;
        white = now;
      }
      if (calm) expect(flashes).toBe(0);
      else expect(flashes).toBeGreaterThan(3);
      expect(flashes).toBeLessThanOrEqual(6);
    }
  });

  it('lets the "!" start large over whoever has just announced an attack', () => {
    const { layers, draw, moments, aiming } = setUp();
    const w = withFoe(ELITE.swift);
    aiming[0] = 1;
    moments.warned[0] = 0;
    const alert = () => layers.signs.seen.find((s) => s.texture === 'alert')!;
    draw(w, { calm: true });
    const usual = alert().scale.x;
    moments.warned[0] = 0;
    draw(w);
    expect(alert().scale.x).toBeGreaterThan(usual * 1.3);
    for (let n = 0; n < 20; n++) draw(w);
    expect(alert().scale.x).toBe(usual);
    // Beside the marks of an elite, not on them and not higher than usual.
    const back = layers.signs.seen.find((s) => s.texture === 'bar')!;
    expect(alert().x).toBeGreaterThan(back.x + back.scale.x * BAR_CUT + 3);
    expect(alert().y).toBe(layers.bodies.seen[0]!.y - 96 * layers.bodies.seen[0]!.scale.y - 5);
    aiming[0] = 0;
    draw(w);
    expect(alert()).toBeUndefined();
  });

  it('keeps no picture of anybody for the next room, because its atlas may be gone', () => {
    const { figures, layers, draw } = setUp();
    draw(behindBoss());
    const all = [...layers.bodies.seen, ...layers.front.seen];
    const old = () => layers.bodies.seen.filter((s) => s.texture !== 'empty');
    expect(old().length).toBeGreaterThan(1);
    expect(all.some((s) => s.texture === HERO_BODY)).toBe(true);
    figures.clear();
    // Parked ones are drawn as well.
    expect(
      [...layers.bodies.children, ...layers.front.children].map((s) => s.texture),
    ).not.toContain(HERO_BODY);
    draw(demoWorld(0, 0));
    expect(old()).toHaveLength(1);
  });
});
