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
  parent: FakeLayer | null = null;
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
  /** As in the library, nobody is in two places. */
  addChild(s: FakeSprite): FakeSprite {
    const before = s.parent?.children;
    before?.splice(before.indexOf(s), 1);
    s.parent = this;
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
    hero: { spot: named('spot'), front: named('rim'), arrow: named('arrow') },
    strongHero: {
      spot: named('strong spot'),
      front: named('strong rim'),
      arrow: named('strong arrow'),
    },
    shots: list('shot', 2),
    strongShots: list('strong shot', 2),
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
