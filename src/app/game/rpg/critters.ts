/**
 * Small animals that live on the maps: pure placement data and a deterministic little walk. They are
 * scenery — they never block anyone and keep off doorways and villagers' homes. The maps' ponds are only
 * one or two tiles wide, too narrow for fish shadows: they get ripples instead.
 */
import type { AnimalKey } from './cast';
import type { MapDef } from './rpg-types';
import { TILE } from './tiles';

export interface Critter {
  readonly kind: AnimalKey;
  readonly x: number;
  readonly y: number;
}

const at = (kind: AnimalKey, x: number, y: number): Critter => ({ kind, x, y });

export const CRITTERS: Readonly<Record<string, readonly Critter[]>> = {
  'player-home': [at('cat', 5, 4)],
  'home-town': [at('cat', 5, 4), at('dog', 10, 9), at('chicken', 3, 10), at('chicken', 13, 9), at('frog', 5, 6)],
  'route-1': [at('frog', 2, 8), at('parrot', 8, 4)],
  'gym-town': [at('dog', 2, 5), at('cat', 10, 9), at('chicken', 3, 10), at('chicken', 9, 10)],
  'route-2': [at('racoon', 8, 8), at('frog', 2, 3)],
  stonehollow: [at('dog', 2, 8), at('racoon', 10, 8)],
  'route-3': [at('parrot', 9, 9)],
  sunreach: [at('cat', 10, 6), at('chicken', 2, 10)],
  'route-4': [at('frog', 2, 5), at('frog', 9, 11), at('frog', 8, 7)],
  mistfall: [at('frog', 2, 6), at('frog', 10, 5), at('cat', 10, 10)],
  'route-5': [at('racoon', 2, 10)],
  crownspire: [at('cat', 10, 9), at('dog', 2, 9)],
  lab: [at('cat', 7, 4)],
  'glimmer-cove': [at('frog', 2, 6), at('parrot', 9, 2)],
  'starfall-crater': [at('racoon', 3, 2)],
};

/** Whether a critter of this kind may be on the tile. */
export function critterFree(map: MapDef, x: number, y: number): boolean {
  const t = map.tiles[y]?.[x];
  if (!t) return false;
  return (
    TILE[t].walkable &&
    t !== 'door' &&
    !map.warps.some((w) => w.x === x && w.y === y) &&
    !map.npcs.some((n) => n.x === x && n.y === y)
  );
}

const STEPS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
/** Tiles of the walk out; the critter comes back the same way. */
const OUT = 6;
/** How far from home it strays. */
const RANGE = 2;

function mix(n: number): number {
  let h = Math.imul(n ^ 0x2545f491, 0x6c8e9cf5);
  h ^= h >>> 15;
  return Math.imul(h, 0x5bd1e995) >>> 0;
}

/** The closed round a critter walks, the same every time. */
export function critterLoop(map: MapDef, c: Critter): readonly (readonly [number, number])[] {
  let x = c.x, y = c.y;
  const out: [number, number][] = [[x, y]];
  const seed = mix(c.x * 31 + c.y * 977 + c.kind.length * 7 + map.width);
  for (let i = 0; i < OUT; i++) {
    const roll = mix(seed + i);
    // one step in five is a rest
    if (roll % 5 !== 0) {
      const [dx, dy] = STEPS[(roll >>> 8) % 4]!;
      const nx = x + dx, ny = y + dy;
      if (Math.abs(nx - c.x) <= RANGE && Math.abs(ny - c.y) <= RANGE && critterFree(map, nx, ny)) [x, y] = [nx, ny];
    }
    out.push([x, y]);
  }
  return [...out, ...out.slice(1, -1).reverse()];
}

export interface CritterPose {
  /** Position in tiles. */
  readonly x: number;
  readonly y: number;
  readonly frame: 0 | 1;
  /** Looking to the right. */
  readonly right: boolean;
  /** Height above the ground in pixels while it hops. */
  readonly lift: number;
}

const PERIOD: Partial<Record<AnimalKey, number>> = { frog: 2.6, cat: 3.2, dog: 2, chicken: 1.5 };

/** Where the critter is `time` seconds in: it moves in the first half of its beat, then idles. */
export function critterAt(loop: readonly (readonly [number, number])[], kind: AnimalKey, time: number): CritterPose {
  const period = PERIOD[kind] ?? 2.4;
  const beat = time / period + mix(loop[0]![0] * 13 + loop[0]![1]) / 2 ** 32;
  const i = Math.floor(beat) % loop.length;
  const part = beat - Math.floor(beat);
  const [x0, y0] = loop[i]!;
  const [x1, y1] = loop[(i + 1) % loop.length]!;
  const k = Math.min(1, part * 2);
  const moving = k < 1 && (x0 !== x1 || y0 !== y1);
  // keep facing the last sideways step
  let right = false;
  for (let back = 0; back < loop.length; back++) {
    const a = loop[(i - back + loop.length) % loop.length]!, b = loop[(i - back + 1 + loop.length) % loop.length]!;
    if (a[0] !== b[0]) {
      right = b[0] > a[0];
      break;
    }
  }
  return {
    x: x0 + (x1 - x0) * k,
    y: y0 + (y1 - y0) * k,
    frame: (moving ? Math.floor(time * 8) % 2 : part > 0.75 && part < 0.85 ? 1 : 0) as 0 | 1,
    right,
    lift: moving && (kind === 'frog' || kind === 'chicken') ? Math.round(Math.sin(k * Math.PI) * 4) : 0,
  };
}
