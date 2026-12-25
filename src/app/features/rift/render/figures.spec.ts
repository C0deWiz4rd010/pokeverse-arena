import { H, KIND, addFoe, type World } from '../../../game/rift/world';
import type { Pixi, PContainer, PSprite, PTexture } from '../../rpg/overworld/pixi-types';
import { demoWorld } from '../demo';
import type { EffectSheet } from './effect-sheet';
import type { FigureAtlas } from './figure-atlas';
import { Figures } from './figures';
import { PARKED, type Frame } from './frame';
import type { Numbers } from './numbers';
import type { Puffs } from './puffs';

/** As much of the drawing library as places sprites. */
class Point {
  x = 0;
  y = 0;
  set(x: number, y = x): void {
    this.x = x;
    this.y = y;
  }
  copyFrom({ x, y }: Point): void {
    this.set(x, y);
  }
}
class Sprite {
  readonly anchor = new Point();
  readonly scale = new Point();
  readonly position = new Point();
  alpha = 1;
  rotation = 0;
  constructor(public texture: unknown) {}
  get x(): number {
    return this.position.x;
  }
}
class Layer {
  readonly children: Sprite[] = [];
  addChild(s: Sprite): Sprite {
    this.children.push(s);
    return s;
  }
}

const texture = (name: string) => name as unknown as PTexture;
const HERO_BODY = { width: 48, height: 48, name: 'hero' };

describe('Figures', () => {
  function setUp() {
    const layers = {
      shadows: new Layer(),
      bodies: new Layer(),
      front: new Layer(),
      signs: new Layer(),
      top: new Layer(),
    };
    const sheet = {
      shadow: texture('shadow'),
      alert: texture('alert'),
      heroSpot: texture('spot'),
      heroFront: texture('rim'),
      heroArrow: texture('arrow'),
      signs: Array.from({ length: 10 }, () => texture('sign')),
    } as unknown as EffectSheet;
    const figures = new Figures(
      { Sprite, Texture: { EMPTY: 'empty' } } as unknown as Pixi,
      layers as unknown as Record<keyof typeof layers, PContainer>,
      sheet,
      { show: () => {} } as unknown as Numbers,
      { burst: () => {} } as unknown as Puffs,
    );
    const known = new Map<number, object>([[25, HERO_BODY]]);
    figures.atlas = {
      get: (id: number) => {
        const body = known.get(id) ?? { width: 96, height: 96, name: 'foe' };
        return { body, white: body, standIn: false };
      },
    } as unknown as FigureAtlas;
    return { figures, layers };
  }

  const frame = (calm: boolean): Frame => ({ dt: 16, alpha: 1, scale: 2, calm });
  const draw = (figures: Figures, w: World, calm = false) =>
    figures.draw(w, frame(calm), new Int16Array(96), false, false);
  const seen = (layer: Layer) => layer.children.filter((s) => s.x !== PARKED);

  /** You behind a boss. */
  function behindBoss(): World {
    const w = demoWorld(0, 0);
    addFoe(w, KIND.snorlax, 143, w.h[H.x]!, w.h[H.y]! + 600, 100);
    return w;
  }

  it.each([false, true])('shows you over whoever stands in front of you, calm: %s', (calm) => {
    const { figures, layers } = setUp();
    draw(figures, behindBoss(), calm);
    const bodies = seen(layers.bodies);
    // The boss covers you in the crowd ...
    expect(bodies.map((s) => (s.texture as { name: string }).name)).toEqual(['hero', 'foe']);
    // ... so you and your rim are there again above it, in the very same place.
    const [again, rim] = seen(layers.front);
    expect(again!.texture).toBe(HERO_BODY);
    expect(again!.position).toEqual(bodies[0]!.position);
    expect(again!.scale).toEqual(bodies[0]!.scale);
    expect(again!.alpha).toBeLessThan(1);
    expect(rim!.texture).toBe('rim');
    expect(rim!.position).toEqual(seen(layers.shadows)[0]!.position);
  });

  it('marks you with an arrow over your head that nobody else has', () => {
    const { figures, layers } = setUp();
    draw(figures, behindBoss());
    const [arrow, ...more] = seen(layers.top);
    expect(more).toEqual([]);
    expect(arrow!.texture).toBe('arrow');
    expect(arrow!.x).toBe(seen(layers.bodies)[0]!.x);
    expect(arrow!.position.y).toBeLessThan(seen(layers.bodies)[0]!.position.y - 20);
  });

  it('shows nothing of you while there is no picture of you', () => {
    const { figures, layers } = setUp();
    draw(figures, behindBoss());
    figures.atlas = { get: () => undefined } as unknown as FigureAtlas;
    draw(figures, behindBoss());
    const all: PSprite[] = Object.values(layers).flatMap(seen) as unknown as PSprite[];
    expect(all).toEqual([]);
  });
});
