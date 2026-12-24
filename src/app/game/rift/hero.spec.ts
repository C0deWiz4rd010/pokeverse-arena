import {
  DODGING,
  STANDING,
  emptyRoom,
  fixtureHero,
  playLog,
  roomFrom,
  walking,
} from '../../../testing/rift-replay';
import { DODGE_COOLDOWN, DODGE_SPEED, DODGE_TICKS, walkSpeed } from './hero';
import { H, KIND, addFoe, createWorld, stepWorld, type World } from './world';

const ROOM = emptyRoom(21, 21);
const world = (speed = 105): World =>
  createWorld(ROOM, fixtureHero({ stats: { ...fixtureHero().stats, speed } }), 'hero');
const at = ({ h }: World) => [h[H.x]!, h[H.y]!] as const;
const RIGHT = 0;
const DOWN = 64;
const LEFT = 128;

describe('walking', () => {
  it('goes 4.4 to 6 tiles per second', () => {
    expect([70, 105, 140].map(walkSpeed)).toEqual([75, 88, 102]);
  });

  it('goes where the input points and stands still without one', () => {
    const w = world(140);
    const [x, y] = at(w);
    playLog(w, [[walking(RIGHT), 10]]);
    expect(at(w)).toEqual([x + 1020, y]);
    expect(w.h[H.px]).toBe(x + 1020 - 102);
    playLog(w, [[walking(DOWN), 10]]);
    expect(at(w)).toEqual([x + 1020, y + 1020]);
    expect(w.h[H.heading]).toBe(DOWN);
    playLog(w, [[STANDING, 10]]);
    expect(at(w)).toEqual([x + 1020, y + 1020]);
    expect([w.h[H.px], w.h[H.py], w.h[H.heading]]).toEqual([...at(w), DOWN]);
  });

  it('is equally fast in all directions', () => {
    for (let angle = 0; angle < 256; angle++) {
      const w = world();
      const [x, y] = at(w);
      playLog(w, [[walking(angle), 50]]);
      const speed = Math.hypot(w.h[H.x]! - x, w.h[H.y]! - y) / 50;
      expect(speed).toBeGreaterThan(86);
      expect(speed).toBeLessThanOrEqual(88.01);
    }
  });
});

describe('dodging', () => {
  it('rolls 12 ticks at full speed, is safe in ticks 1 to 9 and rests until tick 54', () => {
    const w = world();
    const moved: number[] = [];
    const safe: boolean[] = [];
    // Let go and pressed again all the time: it starts anew as soon as it can.
    for (let t = 1; t <= DODGE_COOLDOWN + 1; t++) {
      stepWorld(w, t % 2 ? walking(LEFT, true) : walking(LEFT));
      moved.push(w.h[H.px]! - w.h[H.x]!);
      safe.push(w.h[H.invulnT]! > 0);
    }
    expect(moved.slice(0, DODGE_TICKS)).toEqual(Array(DODGE_TICKS).fill(DODGE_SPEED));
    expect(moved.slice(DODGE_TICKS, DODGE_COOLDOWN).every((d) => d === 88)).toBe(true);
    expect(moved[DODGE_COOLDOWN]).toBe(DODGE_SPEED);
    expect(safe.slice(0, 13)).toEqual([...Array(9).fill(true), ...Array(4).fill(false)]);
    expect(safe.slice(9, DODGE_COOLDOWN)).not.toContain(true);
  });

  it('keeps its direction and needs a new press for the next one', () => {
    const w = world();
    const [x, y] = at(w);
    playLog(w, [
      [walking(RIGHT, true), 1],
      [walking(DOWN, true), 11],
    ]);
    expect(at(w)).toEqual([x + 12 * DODGE_SPEED, y]);
    playLog(w, [[walking(DOWN, true), 80]]);
    expect(w.h[H.dodgeCd]).toBe(0);
    expect(w.h[H.y]).toBe(y + 80 * 88);
  });

  it.each([
    [8, true],
    [9, false],
  ])('a press %i ticks too early: rolls = %s', (early, rolls) => {
    const w = world();
    playLog(w, [
      [DODGING, 1],
      [STANDING, DODGE_COOLDOWN - early - 1],
      [DODGING, 1],
      [STANDING, early - 1],
    ]);
    expect(w.h[H.dodgeT]).toBe(0);
    stepWorld(w, STANDING);
    expect(w.h[H.dodgeT]).toBe(rolls ? DODGE_TICKS : 0);
  });

  it('does not shorten a longer protection', () => {
    const w = world();
    w.h[H.invulnT] = 40;
    stepWorld(w, DODGING);
    expect(w.h[H.invulnT]).toBe(39);
  });

  it('without a direction rolls away from the nearest foe', () => {
    const w = world();
    const [x, y] = at(w);
    addFoe(w, KIND.swarmer, 1, x, y + 5000, 1);
    addFoe(w, KIND.swarmer, 1, x + 2000, y, 1);
    playLog(w, [[DODGING, 12]]);
    expect(at(w)).toEqual([x - 12 * DODGE_SPEED, y]);
  });

  it('rolls from the lower index of two equally near foes', () => {
    const w = world();
    const [x, y] = at(w);
    addFoe(w, KIND.swarmer, 1, x, y + 2000, 1);
    addFoe(w, KIND.swarmer, 1, x + 2000, y, 1);
    playLog(w, [[DODGING, 1]]);
    expect(at(w)).toEqual([x, y - DODGE_SPEED]);
  });

  it('rolls where you look without a foe, or with one on the same spot', () => {
    for (const foes of [0, 1]) {
      const w = world();
      playLog(w, [[walking(DOWN), 1]]);
      const [x, y] = at(w);
      if (foes) addFoe(w, KIND.swarmer, 1, x, y, 1);
      playLog(w, [[DODGING, 1]]);
      expect(at(w)).toEqual([x, y + DODGE_SPEED]);
    }
  });

  it('stops at a wall', () => {
    const w = createWorld(roomFrom(['#####', '#...#', '#####']), fixtureHero(), 'wall');
    playLog(w, [[walking(LEFT, true), 12]]);
    expect(at(w)).toEqual([1024 + 300, 1536]);
  });
});
