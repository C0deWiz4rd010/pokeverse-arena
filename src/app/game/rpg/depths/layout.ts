/** Crystal Depths floors: maps built from nothing but their id, so a reload finds the same cave. */
import { SeededRng } from '../../../core/utils/rng';
import { parseTiles } from '../maps/legend';
import { isWalkableTile } from '../tiles';
import type { Direction, MapDef, NpcDef, SignDef } from '../rpg-types';
import { isDepths } from './ids';
import { wardenTrainer, wildTable } from './tables';

interface Point {
  readonly x: number;
  readonly y: number;
}

export interface FloorPlan {
  readonly map: MapDef;
  /** Where one arrives: beside the exit crystal, facing it. */
  readonly spawn: Point;
  readonly facing: Direction;
  readonly stairs: Point;
}

const BLOCK = 5;
/** Block plus the wall behind it. */
const PITCH = BLOCK + 1;

/** `*` is the pocket a feature may stand in; the four edge middles never depend on it. */
export const ROOM_TEMPLATES: readonly (readonly string[])[] = [
  ['#...#', '.*...', '..#..', '.....', '#...#'],
  ['*....', '.....', '.....', '.....', '....#'],
  ['##.##', '#*.##', '.....', '##.##', '##.##'],
  ['.....', '.###.', '.#*..', '.###.', '.....'],
  ['*..##', '.#...', '.....', '...#.', '##...'],
  ['##..#', '*...#', '..#..', '#....', '#..##'],
];

/** The fixed room of every fifth floor. */
const ARENA = [
  '###########',
  '####.D.####',
  '####...####',
  '###.....###',
  '##.......##',
  '#.........#',
  '#.!.......#',
  '##.......##',
  '###.....###',
  '####!..####',
  '###########',
];

const WARDEN: Point = { x: 4, y: 2 };

function sign(at: Point, feature: 'exit' | 'vein' | 'spring'): SignDef {
  return { ...at, text: `depths:${feature}` };
}

function plan(id: string, rows: readonly string[], spawn: Point, facing: Direction, stairs: Point, signs: SignDef[], rest: Partial<MapDef>): FloorPlan {
  return {
    spawn,
    facing,
    stairs,
    map: {
      id,
      name: 'Crystal Depths',
      width: rows[0]!.length,
      height: rows.length,
      outdoor: false,
      tiles: parseTiles(rows),
      warps: [{ ...stairs, to: '@deeper', toX: 0, toY: 0 }],
      signs,
      npcs: [],
      items: [],
      ...rest,
    },
  };
}

function arena(id: string, floor: number): FloorPlan {
  const warden: NpcDef = {
    id: 'depths-warden',
    ...WARDEN,
    facing: 'down',
    sprite: 'spirit',
    kind: 'talk',
    script: [{ depths: { do: 'warden' } }],
    trainer: wardenTrainer(floor),
  };
  return plan(id, ARENA, { x: 5, y: 9 }, 'left', { x: 5, y: 1 }, [sign({ x: 4, y: 9 }, 'exit'), sign({ x: 2, y: 6 }, 'spring')], {
    npcs: [warden],
  });
}

/** Rooms in a grid, joined by a random spanning tree plus one loop: solvable by construction. */
function cave(id: string, floor: number, seed: number): FloorPlan {
  const rng = new SeededRng(`${seed}:floor:${floor}`);
  const cols = floor <= 3 ? 2 : 3;
  const rows = 2;
  const width = cols * PITCH + 1;
  const height = rows * PITCH + 1;
  const grid = Array.from({ length: height }, () => Array<string>(width).fill('#'));
  const pockets: Point[] = [];

  for (let cell = 0; cell < cols * rows; cell++) {
    const x0 = 1 + (cell % cols) * PITCH;
    const y0 = 1 + Math.floor(cell / cols) * PITCH;
    const template = ROOM_TEMPLATES[rng.int(0, ROOM_TEMPLATES.length - 1)]!;
    const mirrored = rng.chance(0.5);
    template.forEach((row, y) => {
      (mirrored ? [...row].reverse() : [...row]).forEach((c, x) => {
        if (c === '*') pockets[cell] = { x: x0 + x, y: y0 + y };
        grid[y0 + y]![x0 + x] = c === '#' ? '#' : '.';
      });
    });
  }

  const neighbours = (cell: number): number[] => {
    const x = cell % cols;
    const out: number[] = [];
    if (x > 0) out.push(cell - 1);
    if (x < cols - 1) out.push(cell + 1);
    if (cell >= cols) out.push(cell - cols);
    if (cell + cols < cols * rows) out.push(cell + cols);
    return out;
  };
  const links = new Map<number, number[]>();
  const open = (a: number, b: number): void => {
    const [low, high] = a < b ? [a, b] : [b, a];
    const x = low % cols;
    const y = Math.floor(low / cols);
    // the middle of the shared wall, east or south of the lower cell
    if (high === low + 1) grid[y * PITCH + 3]![x * PITCH + PITCH] = '.';
    else grid[y * PITCH + PITCH]![x * PITCH + 3] = '.';
  };
  const join = (a: number, b: number): void => {
    links.set(a, [...(links.get(a) ?? []), b]);
    links.set(b, [...(links.get(b) ?? []), a]);
    open(a, b);
  };

  const start = rng.int(0, cols * rows - 1);
  const visited = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const at = stack[stack.length - 1]!;
    const next = neighbours(at).filter((n) => !visited.has(n));
    if (!next.length) {
      stack.pop();
      continue;
    }
    const to = next[rng.int(0, next.length - 1)]!;
    join(at, to);
    visited.add(to);
    stack.push(to);
  }

  // the stairs lie as far from the entrance as the tree goes
  const distance = new Map([[start, 0]]);
  const queue = [start];
  for (const at of queue) {
    for (const to of links.get(at) ?? []) {
      if (distance.has(to)) continue;
      distance.set(to, distance.get(at)! + 1);
      queue.push(to);
    }
  }
  const far = queue[queue.length - 1]!;

  const walls: [number, number][] = [];
  for (let a = 0; a < cols * rows; a++) {
    for (const b of neighbours(a)) if (b > a && !links.get(a)?.includes(b)) walls.push([a, b]);
  }
  if (walls.length) open(...walls[rng.int(0, walls.length - 1)]!);

  const others = rng.shuffle(pockets.map((_, cell) => cell).filter((cell) => cell !== start && cell !== far));
  const spring = floor % 5 === 3 ? (others[2] ?? others[1]) : undefined;
  const veins = others.slice(0, 2).filter((cell) => cell !== spring);

  const signs = [
    sign(pockets[start]!, 'exit'),
    ...veins.map((cell) => sign(pockets[cell]!, 'vein')),
    ...(spring === undefined ? [] : [sign(pockets[spring]!, 'spring')]),
  ];
  for (const s of signs) grid[s.y]![s.x] = '!';
  const stairs = pockets[far]!;
  grid[stairs.y]![stairs.x] = 'D';

  const rowsOfText = grid.map((row) => row.join(''));
  const { spawn, facing } = besideCrystal(rowsOfText, pockets[start]!, {
    x: 3 + (start % cols) * PITCH,
    y: 1 + Math.floor(start / cols) * PITCH,
  });
  return plan(id, rowsOfText, spawn, facing, stairs, signs, {
    encounter: { rate: 0.08, everywhere: true, table: wildTable(floor) },
  });
}

/**
 * The first free neighbour of the crystal that belongs to the room's passable part (the one holding
 * the top middle), and the way to look at the crystal from there.
 */
function besideCrystal(rows: readonly string[], crystal: Point, entry: Point): { spawn: Point; facing: Direction } {
  const tiles = parseTiles(rows);
  const key = (p: Point): string => `${p.x},${p.y}`;
  const reached = new Set([key(entry)]);
  const queue = [entry];
  for (const { x, y } of queue) {
    for (const p of [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }]) {
      const tile = tiles[p.y]?.[p.x];
      // the stairs are walked onto, never through
      if (!tile || tile === 'door' || !isWalkableTile(tile) || reached.has(key(p))) continue;
      reached.add(key(p));
      queue.push(p);
    }
  }
  const sides: readonly [dx: number, dy: number, facing: Direction][] = [[0, 1, 'up'], [-1, 0, 'right'], [1, 0, 'left'], [0, -1, 'down']];
  for (const [dx, dy, facing] of sides) {
    const spawn = { x: crystal.x + dx, y: crystal.y + dy };
    if (reached.has(key(spawn))) return { spawn, facing };
  }
  throw new Error('No way to the exit crystal'); // ruled out by the templates (see the spec)
}

const cache = new Map<string, FloorPlan>();
const CACHED = 4;

/** The floor behind a depths id; the same object for the same id while it is among the last few. */
export function floorPlan(id: string): FloorPlan | undefined {
  if (!isDepths(id)) return undefined;
  const cached = cache.get(id);
  if (cached) return cached;
  const match = /^depths:([0-9a-z]{1,7}):([1-9]\d{0,2})$/.exec(id);
  const seed = match ? parseInt(match[1]!, 36) : NaN;
  if (!match || !(seed <= 0xffffffff)) return undefined;
  const floor = Number(match[2]);
  const built = floor % 5 === 0 ? arena(id, floor) : cave(id, floor, seed);
  cache.set(id, built);
  if (cache.size > CACHED) cache.delete(cache.keys().next().value!);
  return built;
}

export function depthsMap(id: string): MapDef | undefined {
  return floorPlan(id)?.map;
}
