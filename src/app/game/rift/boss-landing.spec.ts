import { roomFrom } from '../../../testing/rift-replay';
import { bossFits, findLanding, landX, landY } from './boss-landing';
import { HERO_RADIUS } from './collide';
import { BOSSES } from './data/kits';
import { TILE } from './fixed';
import { roomSpec } from './rooms';
import type { RoomSpec } from './types';

const roomOf = (zone: number): RoomSpec =>
  roomSpec({ room: zone * 5 + 4, kind: 'boss', risk: 0, warnPct: 100 }, 'landing');

/** Whether you can stand here, looked up in the slow and simple way. */
function canStand({ solid, w }: RoomSpec, x: number, y: number): boolean {
  return [...solid.keys()].every((tile) => {
    if (solid[tile] === 0) return true;
    const [left, top] = [(tile % w) * TILE, Math.floor(tile / w) * TILE];
    const dx = x - Math.max(left, Math.min(left + TILE, x));
    const dy = y - Math.max(top, Math.min(top + TILE, y));
    return Math.hypot(dx, dy) >= HERO_RADIUS;
  });
}

describe('the landing of a boss', () => {
  it.each(BOSSES.map(({ slug }, zone) => [slug, zone] as const))(
    'is next to you and never in a wall, wherever you stand in the room of %s',
    (_, zone) => {
      const room = roomOf(zone);
      let places = 0;
      let furthest = 0;
      for (let y = TILE; y < (room.h - 1) * TILE; y += 200) {
        for (let x = TILE; x < (room.w - 1) * TILE; x += 200) {
          if (!canStand(room, x, y)) continue;
          places++;
          const isFound = findLanding(room, x, y) && bossFits(room, landX, landY);
          if (!isFound) expect.fail(`no landing for you at ${x}, ${y}`);
          furthest = Math.max(furthest, Math.hypot(landX - x, landY - y));
        }
      }
      expect(places).toBeGreaterThan(4000);
      // His circle has a radius of 2048 at least, so you are in it.
      expect(furthest).toBeLessThan(1300);
    },
  );

  it('is exactly where you are, if there is room', () => {
    expect(findLanding(roomOf(0), 8000, 8100)).toBe(true);
    expect([landX, landY]).toEqual([8000, 8100]);
  });

  it('is nowhere, if there is no room at all', () => {
    const narrow = roomFrom(['#########', '#.......#', '#########']);
    expect(findLanding(narrow, 4 * TILE, 1.5 * TILE)).toBe(false);
    expect(bossFits(narrow, 4 * TILE, 1.5 * TILE)).toBe(false);
    expect(bossFits(roomOf(0), -5000, -5000)).toBe(false);
  });
});
