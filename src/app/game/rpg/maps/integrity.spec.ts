import { describe, expect, it } from 'vitest';
import { MAPS } from './index';
import { TILE } from '../tiles';
import { ledgeLanding, tileAt, warpAt } from '../movement';
import { stepWanderers, initNpcPositions } from '../npc-walk';
import { DEFAULT_RESPAWN, START } from '../save';
import type { Direction, MapDef } from '../rpg-types';

const DIRS: Direction[] = ['up', 'down', 'left', 'right'];
const D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
const key = (x: number, y: number) => `${x},${y}`;
const walkable = (m: MapDef, x: number, y: number) => {
  const t = tileAt(m, x, y);
  return !!t && TILE[t].walkable;
};

/** Every tile a player can arrive on: warp targets, the start and the default respawn. */
function entrances(id: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of Object.values(MAPS))
    for (const w of m.warps) if (w.to === id) out.push([w.toX, w.toY]);
  if (START.map === id) out.push([START.x, START.y]);
  if (DEFAULT_RESPAWN.map === id) out.push([DEFAULT_RESPAWN.x, DEFAULT_RESPAWN.y]);
  return out;
}

/** Tiles reachable from the entrances; static NPCs block, gated warps count as open. */
function flood(m: MapDef, extraBlock?: string): Set<string> {
  const blocked = new Set(m.npcs.filter((n) => !n.wander).map((n) => key(n.x, n.y)));
  if (extraBlock) blocked.add(extraBlock);
  const seen = new Set<string>();
  const queue = entrances(m.id).filter(([x, y]) => !blocked.has(key(x, y)));
  queue.forEach(([x, y]) => seen.add(key(x, y)));
  while (queue.length) {
    const [x, y] = queue.pop()!;
    // Stepping onto a warp leaves the map.
    if (warpAt(m, x, y) && !entrances(m.id).some(([a, b]) => a === x && b === y)) continue;
    for (const dir of DIRS) {
      let nx = x + D[dir][0];
      let ny = y + D[dir][1];
      const hop = ledgeLanding(m, nx, ny, dir);
      if (hop) [nx, ny] = [hop.x, hop.y];
      if (!walkable(m, nx, ny) || blocked.has(key(nx, ny)) || seen.has(key(nx, ny))) continue;
      seen.add(key(nx, ny));
      queue.push([nx, ny]);
    }
  }
  return seen;
}

const adjacent = (reach: Set<string>, x: number, y: number) =>
  DIRS.some((d) => reach.has(key(x + D[d][0], y + D[d][1])));

describe('map integrity (all maps)', () => {
  const maps = Object.values(MAPS);

  it('every warp origin is walkable and every target exists on a walkable tile', () => {
    const bad: string[] = [];
    for (const m of maps) {
      for (const w of m.warps) {
        if (!walkable(m, w.x, w.y)) bad.push(`${m.id} origin ${w.x},${w.y}`);
        if (w.to === '@return') continue;
        const t = MAPS[w.to];
        if (!t || !walkable(t, w.toX, w.toY)) bad.push(`${m.id} -> ${w.to} ${w.toX},${w.toY}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('NPCs (trainers included) stand on walkable tiles (or a gym dais ledge)', () => {
    const bad = maps.flatMap((m) =>
      m.npcs
        .filter((n) => !walkable(m, n.x, n.y) && !(!m.outdoor && tileAt(m, n.x, n.y) === 'ledge'))
        .map((n) => `${m.id}: ${n.id} ${n.x},${n.y}`),
    );
    expect(bad).toEqual([]);
  });

  it('every warp, NPC, sign, item and forage spot is reachable from the entrances', () => {
    const bad: string[] = [];
    for (const m of maps) {
      const reach = flood(m);
      for (const w of m.warps)
        if (!reach.has(key(w.x, w.y))) bad.push(`${m.id} warp ${w.x},${w.y}`);
      for (const n of m.npcs) if (!adjacent(reach, n.x, n.y)) bad.push(`${m.id} npc ${n.id}`);
      for (const s of m.signs) if (!adjacent(reach, s.x, s.y)) bad.push(`${m.id} sign ${s.x},${s.y}`);
      for (const it of m.items) if (!reach.has(key(it.x, it.y))) bad.push(`${m.id} item ${it.item}`);
      for (const f of m.forage ?? [])
        if (!reach.has(key(f.x, f.y))) bad.push(`${m.id} forage ${f.x},${f.y}`);
    }
    expect(bad).toEqual([]);
  });

  it('every notice board can be read and every garden plot walked on', () => {
    const bad: string[] = [];
    for (const m of maps) {
      const reach = flood(m);
      if (m.board) {
        if (tileAt(m, m.board.x, m.board.y) !== 'sign' || !adjacent(reach, m.board.x, m.board.y)) bad.push(`${m.id} board`);
        if (m.signs.some((s) => s.x === m.board!.x && s.y === m.board!.y)) bad.push(`${m.id} board is also a sign`);
      }
      for (const p of m.plots ?? []) if (!reach.has(key(p.x, p.y))) bad.push(`${m.id} plot ${p.x},${p.y}`);
    }
    expect(maps.filter((m) => m.board).map((m) => m.id).sort()).toEqual(
      ['crownspire', 'gym-town', 'home-town', 'mistfall', 'stonehollow', 'sunreach'],
    );
    expect(MAPS['home-town']!.plots).toHaveLength(4);
    expect(bad).toEqual([]);
  });

  it('gives every trainer a flag of its own', () => {
    const flags = maps.flatMap((m) => m.npcs.flatMap((n) => (n.trainer ? [n.trainer.flag] : [])));
    expect(new Set(flags).size).toBe(flags.length);
  });

  it('lets a beginner walk around every trainer on the way to the first gym', () => {
    const m = MAPS['route-1']!;
    const seen = new Set<string>();
    for (const n of m.npcs)
      for (let i = 1; i <= (n.trainer?.sight ?? 0); i++) seen.add(key(n.x + D[n.facing][0] * i, n.y + D[n.facing][1] * i));
    const watched: MapDef = { ...m, tiles: m.tiles.map((row, y) => row.map((t, x) => (seen.has(key(x, y)) ? 'tree' : t))) };
    expect(seen.size).toBeGreaterThan(0);
    for (const w of m.warps) expect(flood(watched).has(key(w.x, w.y)), `${w.x},${w.y}`).toBe(true);
  });

  it('no wanderer can stand where it cuts off a warp', () => {
    const bad: string[] = [];
    for (const m of maps) {
      for (const npc of m.npcs.filter((n) => n.wander)) {
        const solo: MapDef = { ...m, npcs: [npc] };
        // Explore every tile the real walking rules allow.
        const visited = new Set([key(npc.x, npc.y)]);
        const queue = [initNpcPositions(solo)];
        while (queue.length) {
          const pos = queue.pop()!;
          for (let d = 0; d < 4; d++) {
            const rolls = [0, d / 4];
            let i = 0;
            const next = stepWanderers(solo, pos, { x: -9, y: -9 }, () => rolls[i++]!);
            const p = next[npc.id]!;
            if (visited.has(key(p.x, p.y))) continue;
            visited.add(key(p.x, p.y));
            queue.push(next);
          }
        }
        for (const tile of visited) {
          const reach = flood(solo, tile);
          for (const w of m.warps)
            if (!reach.has(key(w.x, w.y))) bad.push(`${m.id} ${npc.id} at ${tile} blocks ${w.x},${w.y}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
