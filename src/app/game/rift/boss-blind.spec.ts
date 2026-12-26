/**
 * Bosses against somebody who never looks at a warning, but keeps walking round and round. All
 * attacks aim at one spot, so this leaves most of them by itself; each boss needs something that it
 * does not get you out of. That it is not worth much with the builds of a real run is measured by
 * hand: from three quarters of the HP some of the ways still win about every third fight, and round
 * the middle of the room of Steelix, three tiles away, about every second.
 */
import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { bossOf } from './bosses';
import { KITS } from './data/kits';
import { EV, YOU } from './events';
import { TILE, headingOf } from './fixed';
import { encodeInput } from './input';
import { heroFromKit, kitOf } from './kit';
import { NO_MODS } from './mods';
import { roomSpec } from './rooms';
import type { HeroSpec, RoomSpec } from './types';
import { EVENT_SIZE, H, createWorld, outcome, stepWorld, type World } from './world';

const TOUGH = fixtureHero({ hp: 9000, mods: { ...fixtureHero().mods, hpPct: 5600 } });

const bossRoom = (zone: RoomSpec['zone']): RoomSpec =>
  roomSpec({ room: zone * 5 + 4, kind: 'boss', risk: 0, warnPct: 100 }, 'blind');

/** The boss has come, and stands and does what you say. */
function arrived(room: RoomSpec, hero: HeroSpec): { w: World; i: number } {
  const w = createWorld(room, hero, 'blind');
  for (let t = 0; t < 200; t++) {
    const i = bossOf(w);
    if (i >= 0 && w.foe.phase[i]! > 0) return { w, i };
    stepWorld(w, 0);
  }
  throw new Error('nobody came');
}

/** Straight on round (x, y), `tiles` away from it. */
function round({ h }: World, x: number, y: number, tiles: number, dir = 1, attacks = 0): number {
  const [dx, dy] = [h[H.x]! - x, h[H.y]! - y];
  const tooFar = Math.hypot(dx, dy) / TILE - tiles;
  const turn = 64 + Math.max(-50, Math.min(50, Math.round(tooFar * 24)));
  const angle = (headingOf(dx, dy) + dir * turn) & 255;
  return encodeInput({ angle, moving: true, dodge: false, attacks });
}

function isHit({ ev, evN }: World): boolean {
  for (let n = 0; n < evN; n++) {
    const code = ev[n * EVENT_SIZE];
    if ((code === EV.hit || code === EV.crit) && ev[n * EVENT_SIZE + 1] === YOU) return true;
  }
  return false;
}

describe('somebody who walks round and round', () => {
  // Inside the reach of its tail.
  it.each([1.5, 2, 2.5].flatMap((tiles) => [1, 2].map((phase) => [tiles, phase] as const)))(
    'is hit in every round of Steelix, %d tiles away from it, in phase %i',
    (tiles, phase) => {
      const { w, i } = arrived(bossRoom(1), TOUGH);
      const { foe, h, room } = w;
      foe.x[i] = (room.w * TILE) / 2;
      foe.y[i] = (room.h * TILE) / 2;
      foe.phase[i] = phase;
      h[H.x] = foe.x[i]!;
      h[H.y] = foe.y[i]! + tiles * TILE;
      let hits = 0;
      let rounds = 0;
      for (let t = 0; t < 2400; t++) {
        h[H.hp] = h[H.maxHp]!;
        foe.hp[i] = phase === 1 ? foe.maxHp[i]! : 100;
        const step = foe.step[i]!;
        stepWorld(w, round(w, foe.x[i]!, foe.y[i]!, tiles));
        if (foe.step[i]! < step) rounds++;
        if (isHit(w)) hits++;
      }
      expect(rounds).toBeGreaterThan(3);
      expect(hits).toBeGreaterThanOrEqual(rounds);
    },
  );

  // Further out the tail does not reach. How far you get until the lanes hit depends on your speed.
  it.each([4, 4.5, 5])(
    'mostly runs into the outer lanes of Steelix, %d tiles away from it',
    (tiles) => {
      const room = { ...emptyRoom(21, 21), zone: 1, kind: 'boss', boss: 'steelix' } as const;
      const met = KITS.flatMap(({ species }) =>
        [1, -1].map((dir) => {
          const { w, i } = arrived(room, heroFromKit(kitOf(species)!, NO_MODS, 9999, false));
          const { foe, h } = w;
          const middle = 10.5 * TILE;
          foe.x[i] = foe.y[i] = h[H.y] = middle;
          h[H.x] = middle + tiles * TILE;
          foe.step[i] = foe.cd[i] = 0;
          for (let t = 0; t < 70; t++) {
            stepWorld(w, round(w, foe.x[i]!, foe.y[i]!, tiles, dir));
            if (isHit(w)) return true;
          }
          return false;
        }),
      );
      expect(met).toHaveLength(36);
      expect(met.filter(Boolean).length).toBeGreaterThan(18);
    },
  );

  it.each([3, 3.5])(
    'round the room of Snorlax, %d tiles from its middle, loses most fights',
    (tiles) => {
      const fights = KITS.flatMap(({ species }) =>
        ['a', 'b', 'c'].map((seed) => {
          const hero = heroFromKit(kitOf(species)!, NO_MODS, 9999, false);
          const w = createWorld(bossRoom(0), hero, seed);
          const [x, y] = [(w.room.w * TILE) / 2, (w.room.h * TILE) / 2];
          while (outcome(w) === 'running' && w.h[H.tick]! < 12_000) {
            stepWorld(w, round(w, x, y, tiles, 1, 15));
          }
          return outcome(w) === 'cleared';
        }),
      );
      expect(fights.filter(Boolean).length / fights.length).toBeLessThan(0.45);
    },
    60_000,
  );
});
