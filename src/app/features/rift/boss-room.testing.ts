/** For specs only: the real room of a boss, played by hand. Nothing in the app loads it. */
import { bossOf } from '../../game/rift/bosses';
import { roomSpec } from '../../game/rift/rooms';
import type { RoomSpec } from '../../game/rift/types';
import { H, createWorld, stepWorld, type World } from '../../game/rift/world';
import { demoHero } from './demo';

export function bossWorld(zone: RoomSpec['zone'], risk: RoomSpec['risk'] = 0): World {
  const room = zone * 5 + 4;
  return createWorld(roomSpec({ room, kind: 'boss', risk, warnPct: 100 }, 'boss'), demoHero(), 'b');
}

/** You stand still and nothing hurts you, until `done` says so after a tick. */
export function playUntil(
  w: World,
  done: (w: World, boss: number) => boolean,
  after: (w: World) => void = () => {},
): void {
  for (let n = 0; n < 5000; n++) {
    w.h[H.hp] = w.h[H.maxHp]!;
    stepWorld(w, 0);
    after(w);
    if (done(w, bossOf(w))) return;
  }
  throw new Error('It never came to that.');
}

/** The next tick begins its second phase, unless it is in the air. */
export function halve({ foe }: World, boss: number): void {
  foe.hp[boss] = Math.floor(foe.maxHp[boss]! / 2);
}
