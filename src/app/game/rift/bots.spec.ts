/**
 * The players of `src/testing/rift-bot.ts` and `rift-player.ts`: what they react to, when, and which
 * buttons they leave alone. Every win rate of this mode is measured with them, so a change here
 * changes what all those numbers mean.
 */
import { FREE_KITS, LATE, createBot, lateOf, playRooms } from '../../../testing/rift-bot';
import { createPlayer } from '../../../testing/rift-player';
import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { BITE_RADIUS } from './ai';
import { startFoeArea } from './areas';
import { AREA_SHAPE, typeCode } from './codes';
import { HERO_RADIUS } from './collide';
import { TILE } from './fixed';
import { ARCHETYPES } from './foes';
import { walkSpeed } from './hero';
import { decodeInput } from './input';
import type { HeroSpec, RiftMove } from './types';
import { H, KIND, addFoe, createWorld, stepWorld, type World } from './world';
import { isWindingUp } from './warnings';

const BUG = typeCode('bug');

/** Ticks since the first picture of a runner's warning when the bot first walks, or -1. It stands where it is hit. */
function reactionOf(...bot: Parameters<typeof createBot>): number {
  const room = { ...emptyRoom(21, 21), waves: [{ foes: [] }] };
  const w = createWorld(room, fixtureHero(), 'bots');
  // Far enough that the bot has no other reason to walk.
  const i = addFoe(w, KIND.runner, 9999, w.h[H.x]! + 3 * TILE, w.h[H.y]!, 9000);
  const play = createBot(...bot);
  let warned = 0;
  while (warned === 0 || isWindingUp(w, i)) {
    const input = play(w);
    if (decodeInput(input).moving) return warned - 1;
    // Nobody pushes the runner or puts it to sleep.
    stepWorld(w, input & 0x3ff);
    if (isWindingUp(w, i)) warned++;
  }
  return -1;
}

describe('the simple bot', () => {
  it('leaves a warning at the last moment that is enough for the slowest Pokémon', () => {
    expect(LATE).toBe(Math.ceil((BITE_RADIUS + HERO_RADIUS) / walkSpeed(70)));
  });

  it('does nothing about it before', () => {
    const left = ARCHETYPES.runner.warning - reactionOf('simple');
    expect(left).toBeLessThanOrEqual(LATE);
    // It looks up every six ticks.
    expect(left).toBeGreaterThan(LATE - 6);
  });

  /** Ticks at which the bot looks up for an area of this shape. */
  function lateFor(shape: number, a: number, b: number): number {
    const w = createWorld(emptyRoom(21, 21), fixtureHero(), 'late');
    return lateOf(w, startFoeArea(w, 0, shape, 5000, 5000, 0, a, b, 90, 60, BUG));
  }

  it('looks up earlier for a larger warning, as its middle is further from the rim', () => {
    const { circle, ring, cone, lane } = AREA_SHAPE;
    expect(lateFor(circle, BITE_RADIUS, 0)).toBe(LATE);
    expect(lateFor(circle, 1536, 0)).toBe(25);
    expect(lateFor(circle, 2560, 0)).toBe(39);
    // Out of a ring to both sides, out of a cone from halfway, out of a lane to the side.
    expect(lateFor(ring, 5120, 2048)).toBe(25);
    expect(lateFor(cone, 3072, 43)).toBe(25);
    expect(lateFor(lane, 10_240, 512)).toBe(LATE);
  });

  it('can be told to ignore warnings', () => {
    expect(reactionOf('simple', 0)).toBe(-1);
  });

  /**
   * Zone 1 is there to teach what a warning means. A starter whose healing outweighs every hit would
   * win there without looking, and no number of the foes could change that for it alone.
   */
  it.each(FREE_KITS)('never survives zone 1 with warnings ignored (kit %i)', (species) => {
    const rooms = [0, 1, 2, 3, 4];
    for (let n = 0; n < 10; n++) {
      const last = playRooms({ species, bot: 'simple', rooms, late: 0 }, `ignored ${n}`).at(-1)!;
      expect(last.outcome, `seed ${n}`).toBe('down');
    }
  });
});

describe('the good bot', () => {
  it('reacts twelve ticks after it could see the warning', () => {
    const seen = reactionOf('good');
    expect(seen).toBeGreaterThanOrEqual(12);
    expect(seen).toBeLessThan(12 + 6);
  });
});

/** A big boss room with a boss that only stands there, 4 tiles to the right of you. */
function bossRoom(hero: Partial<HeroSpec> = {}): World {
  const room = { ...emptyRoom(21, 21), kind: 'boss' as const, boss: 'steelix' as const };
  const w = createWorld(room, fixtureHero(hero), 'boss room');
  const i = addFoe(w, KIND.steelix, 208, w.h[H.x]! + 4 * TILE, w.h[H.y]!, 9000);
  // It has come already and rests for a long time.
  w.h[H.wave] = w.foe.phase[i] = 1;
  w.foe.cd[i] = 9999;
  return w;
}
/** A warning around a place so many tiles from you, of which `seen` ticks are over. */
function warn(w: World, shape: number, dx: number, a: number, b: number, seen = 12, ticks = 60) {
  const at = startFoeArea(w, 0, shape, w.h[H.x]! + dx * TILE, w.h[H.y]!, 0, a, b, ticks, 60, BUG);
  w.area.windup[at] = ticks - seen;
}

describe('the way out in a boss room', () => {
  it('stops in the hole of a ring instead of running through it', () => {
    const w = bossRoom();
    // You stand on the ring, half a tile from its hole. A walk of 48 ticks would lead across it.
    warn(w, AREA_SHAPE.ring, 3, 5632, 2560);
    const bot = createBot('good');
    const seen: boolean[] = [];
    const start = w.h[H.x]!;
    for (let t = 0; t < 47; t++) {
      const input = bot(w);
      seen.push(decodeInput(input).moving);
      w.h[H.dodgeCd] = 99;
      stepWorld(w, input & 0x1ff);
    }
    expect(seen[0]).toBe(true);
    expect(seen.at(-1)).toBe(false);
    expect(w.h[H.x]! - start).toBeGreaterThan(TILE / 2);
    expect(w.h[H.taken]).toBe(0);
  });

  it('is cut at walls', () => {
    const w = bossRoom();
    // In the left corner of the room, with a lane along the wall: only one side is open.
    w.h[H.x] = TILE + HERO_RADIUS;
    w.foe.x[0] = w.h[H.x]! + 4 * TILE;
    const at = startFoeArea(
      w,
      0,
      AREA_SHAPE.lane,
      w.h[H.x]!,
      1.5 * TILE,
      64,
      20 * TILE,
      512,
      60,
      60,
      BUG,
    );
    w.area.windup[at] = 40;
    const { angle, moving } = decodeInput(createBot('good')(w));
    expect(moving).toBe(true);
    expect(angle < 64 || angle > 192).toBe(true);
  });
});

describe('the buttons in whole runs', () => {
  const move = (over: Partial<RiftMove>): RiftMove => ({ ...fixtureHero().moves[0]!, ...over });
  const moves = [move({}), move({ shape: 'dash' }), move({ recoil: 33 }), move({})];
  const pressed = (w: World, id: Parameters<typeof createPlayer>[0] = 'walker') =>
    decodeInput(createPlayer(id)(w)).attacks;

  it('are all held when nothing speaks against it', () => {
    expect(pressed(bossRoom({ moves }))).toBe(15);
  });

  it('do not dash into a warning that could be seen for 12 ticks', () => {
    const near = bossRoom({ moves });
    warn(near, AREA_SHAPE.circle, 4, TILE, 0);
    expect(pressed(near)).toBe(15 - 2);
    const fresh = bossRoom({ moves });
    warn(fresh, AREA_SHAPE.circle, 4, TILE, 0, 11);
    expect(pressed(fresh)).toBe(15);
    // 3.5 tiles and its radius of 1.
    const far = bossRoom({ moves });
    warn(far, AREA_SHAPE.circle, 4.5, TILE, 0);
    expect(pressed(far)).toBe(15);
  });

  it('pay no recoil below 60 % of the HP', () => {
    const w = bossRoom({ moves });
    w.h[H.hp] = Math.ceil(w.h[H.maxHp]! * 0.6);
    expect(pressed(w)).toBe(15);
    w.h[H.hp] = w.h[H.hp]! - 1;
    expect([pressed(w), pressed(w, 'simple'), pressed(w, 'good')]).toEqual([11, 11, 11]);
  });

  it('the plain bots of the zone 1 check have no such rules', () => {
    const w = bossRoom({ moves });
    w.h[H.hp] = 1;
    warn(w, AREA_SHAPE.circle, 4, TILE, 0);
    expect(decodeInput(createBot('simple')(w)).attacks).toBe(15);
  });

  it('of the walker never dodge, and are else those of the good bot', () => {
    const inputs = (id: 'good' | 'walker') => {
      const w = bossRoom({ moves });
      // Too late to walk out of it.
      warn(w, AREA_SHAPE.circle, 0, 3 * TILE, 0, 53);
      return decodeInput(createPlayer(id)(w));
    };
    const good = inputs('good');
    expect(good.dodge).toBe(true);
    expect(inputs('walker')).toEqual({ ...good, dodge: false });
  });
});
