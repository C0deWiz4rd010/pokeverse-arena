import { emptyRoom, fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { AREA_SHAPE, OWNER, SHOT_KIND, typeCode } from './codes';
import { EV } from './events';
import { TILE } from './fixed';
import { loseFoeHp } from './health';
import { SHOT_SPEED, aimFoeShot, fireFoeShot, fireShot, freeShots } from './shots';
import type { HeroSpec, RiftMove, RoomSpec } from './types';
import { EVENT_SIZE, H, KIND, SHOT_CAP, addFoe, createWorld, stepWorld, type World } from './world';

const NEUTRAL = 9999;
const BUG = typeCode('bug');
const move = (over: Partial<RiftMove>): RiftMove => ({ ...fixtureHero().moves[0]!, ...over });
const world = (type: RiftMove['type'], room: RoomSpec = emptyRoom(21, 21)): World => {
  const hero: Partial<HeroSpec> = { types: [], moves: [move({ type, shape: 'shot', power: 60 })] };
  return createWorld(room, fixtureHero(hero), 'shots');
};
const foeAt = (w: World, dx: number, dy: number, hp = 5000) =>
  addFoe(w, KIND.thrower, NEUTRAL, w.h[H.x]! + dx * TILE, w.h[H.y]! + dy * TILE, hp);
/** Foes in the order in which they were hit, while everybody stays where they are. */
function hits(w: World, ticks: number): number[] {
  const seen: number[] = [];
  const places = [w.foe.x.slice(), w.foe.y.slice()] as const;
  for (let t = 0; t < ticks; t++) {
    w.foe.x.set(places[0]);
    w.foe.y.set(places[1]);
    stepWorld(w, 0);
    for (let n = 0; n < w.evN; n++) {
      const [code, who] = w.ev.subarray(n * EVENT_SIZE);
      if (code === EV.hit || code === EV.crit) seen.push(who!);
    }
  }
  return seen;
}

describe('your shots', () => {
  it('hit the first foe and are gone', () => {
    const w = world('dark');
    foeAt(w, 4, 0);
    foeAt(w, 2, 0);
    fireShot(w, 0, SHOT_KIND.lead, 0, 1000, -1, 0);
    expect(hits(w, 40)).toEqual([1]);
    expect(w.shot.kind[0]).toBe(0);
  });

  it('take the lower index of two they touch at once', () => {
    const w = world('dark');
    foeAt(w, 2, 0.2);
    foeAt(w, 2, -0.2);
    fireShot(w, 0, SHOT_KIND.lead, 0, 1000, -1, 0);
    expect(hits(w, 40)).toEqual([0]);
  });

  it('pass one foe when they pierce, and never hit it twice', () => {
    const w = world('dark');
    foeAt(w, 2.4, 0);
    foeAt(w, 2, 0);
    foeAt(w, 4, 0);
    fireShot(w, 0, SHOT_KIND.lead, 0, 1000, -1, 1);
    expect(hits(w, 40)).toEqual([1, 0]);
    const alone = world('dark');
    foeAt(alone, 2, 0);
    fireShot(alone, 0, SHOT_KIND.lead, 0, 1000, -1, 1);
    expect(hits(alone, 40)).toEqual([0]);
  });

  it('end at a wall, except those of Ghost', () => {
    const room = roomFrom(['##########', '#@..#....#', '##########']);
    const reached = (type: RiftMove['type']) => {
      const w = world(type, room);
      foeAt(w, 5, 0);
      fireShot(w, 0, SHOT_KIND.lead, 0, 1000, -1, 0);
      return hits(w, 40);
    };
    expect(reached('dark')).toEqual([]);
    expect(reached('ghost')).toEqual([0]);
  });

  it('of Ghost still end where the room does', () => {
    const w = world('ghost', roomFrom(['####', '#@.#', '####']));
    fireShot(w, 0, SHOT_KIND.lead, 128, 1000, -1, 0);
    for (let t = 0; t < 9; t++) stepWorld(w, 0);
    expect(w.shot.kind[0]).toBe(0);
  });

  it('follow their target when they are homing', () => {
    const reached = (target: number) => {
      const w = world('dark');
      foeAt(w, 3, 2);
      fireShot(w, 0, SHOT_KIND.lead, 0, 1000, target, 0);
      return hits(w, 40);
    };
    expect(reached(-1)).toEqual([]);
    expect(reached(0)).toEqual([0]);
  });

  it('fly straight on when the target is gone', () => {
    const w = world('dark');
    const target = foeAt(w, 5, 5);
    fireShot(w, 0, SHOT_KIND.lead, 0, 1000, target, 0);
    stepWorld(w, 0);
    w.foe.kind[target] = 0;
    stepWorld(w, 0);
    const [vx, vy] = [w.shot.vx[0], w.shot.vy[0]];
    for (let t = 0; t < 5; t++) stepWorld(w, 0);
    expect([w.shot.homing[0], w.shot.vx[0], w.shot.vy[0]]).toEqual([0, vx, vy]);
  });

  it('never follow a newcomer who takes the place of their target', () => {
    const w = world('dark');
    const target = foeAt(w, 5, 5, 1);
    foeAt(w, -5, 0);
    fireShot(w, 0, SHOT_KIND.lead, 0, 1000, target, 0);
    fireShot(w, 0, SHOT_KIND.lead, 128, 1000, 1, 0);
    stepWorld(w, 0);
    loseFoeHp(w, target, 1);
    // The one that follows somebody else goes on.
    expect([w.shot.homing[0], w.shot.homing[1]]).toEqual([0, 2]);
    expect(foeAt(w, 3, -2)).toBe(target);
    const { vx, vy } = w.shot;
    const way = [vx[0], vy[0]];
    for (let t = 0; t < 30; t++) {
      stepWorld(w, 0);
      expect([vx[0], vy[0]]).toEqual(way);
    }
    expect(w.foe.hp[target]).toBe(5000);
  });

  it('remember their last place for the picture', () => {
    const w = world('dark');
    fireShot(w, 0, SHOT_KIND.lead, 64, 1000, -1, 0);
    for (let t = 0; t < 5; t++) {
      stepWorld(w, 0);
      expect(w.shot.y[0]! - w.shot.py[0]!).toBe(SHOT_SPEED);
    }
  });

  it('come from Psychic and Bug attacks as homing ones, two of them pass a foe', () => {
    const columns = (type: RiftMove['type'], homing = false) => {
      const w = createWorld(
        emptyRoom(21, 21),
        fixtureHero({ moves: [move({ type, homing, shape: 'shot', windup: 0 })] }),
        'made',
      );
      foeAt(w, 4, 0);
      stepWorld(w, 1 << 10);
      return [w.shot.homing[0], w.shot.pierce[0]];
    };
    expect(columns('psychic')).toEqual([1, 0]);
    expect(columns('bug')).toEqual([1, 1]);
    expect(columns('flying')).toEqual([0, 1]);
    expect(columns('fire')).toEqual([0, 0]);
    expect(columns('fire', true)).toEqual([1, 0]);
  });
});

describe('shots of foes', () => {
  it('hit you, but no foes, and are gone', () => {
    const w = world('dark');
    const shooter = foeAt(w, -4, 0);
    foeAt(w, -2, 0);
    expect(fireFoeShot(w, shooter, 0, 85, 50, BUG)).toBe(0);
    expect(w.shot.owner[0]).toBe(OWNER.foe);
    expect(hits(w, 80)).toEqual([-1]);
    expect(w.h[H.taken]).toBeGreaterThan(0);
    expect(w.shot.kind[0]).toBe(0);
  });

  it('keep the power their foe had, whoever has its place later', () => {
    const w = world('dark');
    const shooter = foeAt(w, -4, 0);
    w.foe.burnT[shooter] = 100;
    fireFoeShot(w, shooter, 0, 85, 50, BUG);
    expect([w.shot.slot[0], w.shot.power[0]]).toEqual([NEUTRAL, 40]);
    w.foe.kind[shooter] = 0;
    for (let t = 0; t < 60; t++) stepWorld(w, 0);
    expect(w.h[H.taken]).toBeGreaterThan(0);
  });

  it('fly past while nothing can hurt you', () => {
    const w = world('dark');
    const shooter = foeAt(w, -4, 0);
    fireFoeShot(w, shooter, 0, 85, 50, BUG);
    for (let t = 0; t < 80; t++) {
      w.h[H.invulnT] = 5;
      stepWorld(w, 0);
    }
    expect(w.h[H.taken]).toBe(0);
    expect(w.shot.x[0]).toBeGreaterThan(w.h[H.x]!);
  });

  it('need a free place', () => {
    const w = world('dark');
    w.shot.kind.fill(1);
    expect(fireFoeShot(w, foeAt(w, -4, 0), 0, 85, 50, BUG)).toBe(-1);
    expect(freeShots(w, 1)).toBe(false);
    w.shot.kind.fill(0, SHOT_CAP - 3);
    expect([freeShots(w, 3), freeShots(w, 4)]).toEqual([true, false]);
  });

  it('are announced by a line that hurts nobody', () => {
    const w = world('dark');
    aimFoeShot(w, foeAt(w, -4, 0), 0, 36, BUG);
    expect([w.area.shape[0], w.area.windup[0], w.area.power[0]]).toEqual([AREA_SHAPE.lane, 36, 0]);
    for (let t = 0; t < 45; t++) stepWorld(w, 0);
    expect([w.h[H.taken], w.area.shape[0]]).toEqual([0, 0]);
  });
});
