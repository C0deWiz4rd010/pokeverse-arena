import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { ELITE } from './codes';
import { hitFoe } from './effects';
import { EV } from './events';
import { TILE } from './fixed';
import { enterFoe } from './foes';
import { FRONT_PCT } from './guard';
import { stunFoe } from './status';
import { EVENT_SIZE, H, KIND, addFoe, createWorld, type World } from './world';

const NEUTRAL = 9999;
const world = () => createWorld(emptyRoom(21, 21), fixtureHero(), 'guard');
/** A foe two tiles to the right of you that looks in this direction. */
function facing(w: World, kind: number, heading: number): number {
  const i = addFoe(w, kind, NEUTRAL, w.h[H.x]! + 2 * TILE, w.h[H.y]!, 9000);
  w.foe.heading[i] = heading;
  return i;
}
const codes = (w: World) => Array.from({ length: w.evN }, (_, n) => w.ev[n * EVENT_SIZE]);

/** Mean damage of many hits. */
function mean(w: World, i: number): number {
  let sum = 0;
  for (let n = 0; n < 400; n++) {
    w.foe.hp[i] = 9000;
    sum += hitFoe(w, i, 0, 1000, true);
  }
  return sum / 400;
}

describe('the front of a guard', () => {
  it('lets 40 % through, exactly as wide as its own blow', () => {
    const damage = (heading: number) => {
      const w = world();
      return mean(w, facing(w, KIND.guard, heading));
    };
    const back = damage(0);
    const of = (heading: number) => damage(heading) / back;
    expect(of(128)).toBeCloseTo(FRONT_PCT / 100, 1);
    expect(of(128 + 32)).toBeCloseTo(FRONT_PCT / 100, 1);
    expect(of(128 - 32)).toBeCloseTo(FRONT_PCT / 100, 1);
    expect(of(128 + 33)).toBeCloseTo(1, 1);
  });

  it('protects nobody else and not while it is stopped', () => {
    const w = world();
    const guard = facing(w, KIND.guard, 128);
    const behind = mean(w, facing(w, KIND.shooter, 128));
    expect(mean(w, guard) / behind).toBeCloseTo(FRONT_PCT / 100, 1);
    stunFoe(w, guard, 60);
    expect(mean(w, guard) / behind).toBeCloseTo(1, 1);
  });

  it('says so', () => {
    const w = world();
    const i = facing(w, KIND.guard, 128);
    hitFoe(w, i, 0, 1000, true);
    expect(codes(w).filter((code) => code === EV.guard)).toHaveLength(1);
    w.evN = 0;
    w.foe.heading[i] = 0;
    hitFoe(w, i, 0, 1000, true);
    expect(codes(w)).not.toContain(EV.guard);
  });
});

describe('the shield of an elite', () => {
  it('takes the hits first and never comes back', () => {
    const w = world();
    const i = enterFoe(w, KIND.runner, 19, 3000, 3000, ELITE.shield, 2);
    const full = w.foe.hp[i]!;
    let last = w.foe.shield[i]!;
    let hits = 0;
    while (w.foe.shield[i]! > 0) {
      hitFoe(w, i, 0, 1000, true);
      expect(w.foe.shield[i]).toBeLessThan(last);
      last = w.foe.shield[i]!;
      hits++;
    }
    expect(hits).toBeGreaterThan(2);
    // The hit that broke it went on.
    expect(w.foe.hp[i]).toBeLessThanOrEqual(full);
    expect(codes(w)).toContain(EV.block);
    const before = w.foe.hp[i]!;
    const lost = hitFoe(w, i, 0, 1000, true);
    expect(lost).toBeGreaterThan(0);
    expect(w.foe.hp[i]).toBe(before - lost);
  });
});
