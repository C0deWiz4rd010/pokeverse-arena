/** For specs only: as much of the drawing library as places sprites. Nothing in the app loads it. */
import type { Pixi, PContainer, PTexture } from '../../rpg/overworld/pixi-types';
import type { EffectSheet } from './effect-sheet';
import { PARKED } from './frame';

export class FakePoint {
  x = 0;
  y = 0;
  set(x: number, y = x): void {
    this.x = x;
    this.y = y;
  }
  copyFrom({ x, y }: FakePoint): void {
    this.set(x, y);
  }
}

export class FakeSprite {
  readonly anchor = new FakePoint();
  readonly scale = new FakePoint();
  readonly position = new FakePoint();
  alpha = 1;
  rotation = 0;
  tint = 0xffffff;
  constructor(public texture: unknown) {}
  get x(): number {
    return this.position.x;
  }
  get y(): number {
    return this.position.y;
  }
}

export class FakeLayer {
  readonly children: FakeSprite[] = [];
  addChild(s: FakeSprite): FakeSprite {
    this.children.push(s);
    return s;
  }
  /** Whoever is not parked, from back to front. */
  get seen(): FakeSprite[] {
    return this.children.filter((s) => s.x !== PARKED);
  }
  /** What they show, by name. */
  get names(): unknown[] {
    return this.seen.map((s) => s.texture);
  }
}

export const fakePixi = { Sprite: FakeSprite, Texture: { EMPTY: 'empty' } } as unknown as Pixi;

export const asContainer = (layer: FakeLayer): PContainer => layer as unknown as PContainer;

const named = (name: string): PTexture => name as unknown as PTexture;

/** Every texture is its own name. */
export function fakeSheet(): EffectSheet {
  const list = (name: string, count: number): PTexture[] =>
    Array.from({ length: count }, (_, i) => named(`${name} ${i}`));
  return {
    shadow: named('shadow'),
    alert: named('alert'),
    heroSpot: named('spot'),
    heroFront: named('rim'),
    heroArrow: named('arrow'),
    bossArrow: named('boss arrow'),
    signs: list('sign', 10),
    elites: list('elite', 4),
    waves: list('wave', 2),
    bubble: named('bubble'),
    guard: named('guard'),
    halo: named('halo'),
    tick: named('tick'),
    bar: named('bar'),
  } as unknown as EffectSheet;
}
