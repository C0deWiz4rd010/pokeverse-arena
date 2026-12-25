import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { startFoeArea } from './areas';
import { AREA_SHAPE, FOE_STATE, typeCode } from './codes';
import { EV, STATUS, YOU } from './events';
import { ARCHETYPES } from './foes';
import { encodeInput } from './input';
import {
  IMMUNE_TICKS,
  afflictFoe,
  afflictHero,
  burnFoe,
  chillFoe,
  chillHero,
  confuseFoe,
  crackFoe,
  poisonFoe,
  slowFoe,
  strengthOf,
  stunFoe,
  typeOnHero,
  weakenFoe,
} from './status';
import type { AilmentId, HeroSpec, RiftMove } from './types';
import { EVENT_SIZE, FOE, H, KIND, addFoe, createWorld, stepWorld, type World } from './world';

const NEUTRAL = 9999;
/** Of the throwers that walk about here. */
const PACE = ARCHETYPES.thrower.speed;

function world(hero: Partial<HeroSpec> = {}): World {
  return createWorld(emptyRoom(21, 21), fixtureHero(hero), 'status');
}
const ATTACK = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 });
/** An attack that does nothing but give this status, so that it comes at the right point of a tick. */
const spore = (id: AilmentId): RiftMove => ({
  ...fixtureHero().moves[0]!,
  power: 0,
  shape: 'blast',
  windup: 0,
  cooldown: 9999,
  ailment: { id, chance: 100 },
});
/** A foe far to the right that is walking towards you. */
function walker(w: World, over: { kind?: number; species?: number; hp?: number } = {}): number {
  const { kind = KIND.thrower, species = NEUTRAL, hp = 960 } = over;
  const i = addFoe(w, kind, species, w.h[H.x]! + 8000, w.h[H.y]!, hp);
  // Or it would stand still until it thinks for the first time.
  w.foe.state[i] = FOE_STATE.walking;
  w.foe.heading[i] = 128;
  return i;
}
const ticks = (w: World, count: number, each?: () => void) => {
  for (let t = 0; t < count; t++) {
    stepWorld(w, 0);
    each?.();
  }
};
const events = (w: World) =>
  Array.from({ length: w.evN }, (_, n) => [...w.ev.subarray(n * EVENT_SIZE, n * EVENT_SIZE + 3)]);
/** Steps of the foe in each of the next ticks. */
function steps(w: World, i: number, count: number): number[] {
  const all: number[] = [];
  ticks(w, count, () => all.push(w.foe.px[i]! - w.foe.x[i]!));
  return all;
}

describe('losses of a foe', () => {
  it.each([
    ['burn', 960, KIND.thrower, 6, 10],
    ['burn', 50, KIND.thrower, 6, 1],
    ['burn', 3000, KIND.snorlax, 6, 7],
    ['poison', 960, KIND.thrower, 12, 10],
    ['toxic', 960, KIND.thrower, 12, 15],
    ['toxic', 5400, KIND.steelix, 12, 21],
  ] as const)('%s with %i HP, kind %i: %i times %i', (ailment, hp, kind, times, loss) => {
    // Whenever it begins, the number of losses is the same.
    for (const wait of [0, 1, 13, 29]) {
      const w = world({ moves: [spore(ailment)] });
      const i = walker(w, { kind, hp });
      w.foe.x[i] = w.h[H.x]! + 5000;
      ticks(w, wait);
      const lost: number[] = [];
      let before: number = hp;
      stepWorld(w, ATTACK);
      expect(events(w)).toContainEqual([EV.status, i, STATUS[ailment]]);
      if (w.foe.hp[i] !== before) lost.push(before - w.foe.hp[i]!);
      before = w.foe.hp[i]!;
      ticks(w, 500, () => {
        if (w.foe.hp[i] !== before) lost.push(before - w.foe.hp[i]!);
        before = w.foe.hp[i]!;
      });
      expect(lost, `after ${wait}`).toEqual(Array(times).fill(loss));
      expect([w.h[H.dealt], w.foe.toxic[i]]).toEqual([times * loss, 0]);
    }
  });

  it('come at the tick of the foe, which a refresh does not move', () => {
    const w = world();
    for (let n = 0; n < 35; n++) walker(w);
    const due: number[] = [];
    ticks(w, 240, () => {
      burnFoe(w, 34);
      if (events(w).some(([code, who]) => code === EV.loss && who === 34)) due.push(w.h[H.tick]!);
    });
    expect(due).toEqual([26, 56, 86, 116, 146, 176, 206, 236]);
  });

  it('defeat it', () => {
    const w = world();
    const i = walker(w, { hp: 2 });
    burnFoe(w, i);
    ticks(w, 60);
    expect([w.foe.kind[i], w.h[H.kills], w.h[H.alive], w.h[H.dealt]]).toEqual([0, 1, 0, 2]);
  });

  it('are refreshed, not added up, and toxic stays toxic', () => {
    const w = world();
    const i = walker(w);
    poisonFoe(w, i, false);
    ticks(w, 100);
    poisonFoe(w, i, true);
    expect([w.foe.toxic[i], w.foe.poisonT[i]]).toEqual([1, 360]);
    ticks(w, 100);
    poisonFoe(w, i, false);
    expect([w.foe.toxic[i], w.foe.poisonT[i]]).toEqual([1, 360]);
    expect(w.evN).toBe(0);
  });
});

describe('slower foes', () => {
  it('a slow of 30 % for 60 ticks', () => {
    const w = world();
    const i = walker(w);
    slowFoe(w, i, 30, 60, STATUS.slow);
    expect(steps(w, i, 62)).toEqual([...Array(60).fill(25), PACE, PACE]);
  });

  it('paralysis halves the pace for 180 ticks, a boss loses 30 % at most', () => {
    const w = world();
    const [i, boss] = [walker(w), walker(w, { kind: KIND.snorlax })];
    w.foe.y[boss] = w.foe.y[boss]! + 4000;
    afflictFoe(w, i, 'paralysis');
    afflictFoe(w, boss, 'paralysis');
    expect([w.foe.slowPct[i], w.foe.slowPct[boss]]).toEqual([50, 30]);
    expect(steps(w, i, 150)).toEqual(Array(150).fill(PACE / 2));
  });

  it('the stronger slow wins and a weaker one does not prolong it', () => {
    const w = world();
    const i = walker(w);
    slowFoe(w, i, 30, 200, STATUS.slow);
    slowFoe(w, i, 50, 20, STATUS.paralysis);
    expect([w.foe.slowPct[i], w.foe.slowT[i]]).toEqual([50, 21]);
    slowFoe(w, i, 30, 200, STATUS.slow);
    expect([w.foe.slowPct[i], w.foe.slowT[i]]).toEqual([50, 21]);
    ticks(w, 21);
    expect([w.foe.slowPct[i], w.foe.slowT[i]]).toEqual([0, 0]);
  });
});

describe('stopped foes', () => {
  it('three chills within 180 ticks freeze for 60', () => {
    const w = world();
    const i = walker(w);
    chillFoe(w, i, 1);
    ticks(w, 180);
    chillFoe(w, i, 1);
    expect(w.foe.chill[i]).toBe(2);
    ticks(w, 181);
    expect(w.foe.chill[i]).toBe(0);
    w.foe.x[i] = w.h[H.x]! + 8000;
    w.foe.state[i] = FOE_STATE.walking;
    for (let n = 0; n < 3; n++) chillFoe(w, i, 1);
    expect(events(w).at(-1)).toEqual([EV.status, i, STATUS.freeze]);
    expect([w.foe.chill[i], w.foe.freezeT[i]]).toEqual([0, 61]);
    expect(steps(w, i, 61)).toEqual([...Array(60).fill(0), PACE]);
  });

  it('are immune to every stop for 240 ticks after it', () => {
    const w = world();
    const i = walker(w);
    stunFoe(w, i, 20);
    expect(steps(w, i, 21)).toEqual([...Array(20).fill(0), PACE]);
    let free = 0;
    while (free < 1000) {
      afflictFoe(w, i, 'sleep');
      afflictFoe(w, i, 'freeze');
      if (w.foe.sleepT[i]! + w.foe.freezeT[i]! > 0) break;
      ticks(w, 1);
      free++;
    }
    expect(free).toBe(IMMUNE_TICKS - 1);
  });

  it('break off their attack', () => {
    const w = world();
    const i = walker(w);
    startFoeArea(w, i, AREA_SHAPE.circle, 0, 0, 0, 900, 0, 40, 50, typeCode('bug'));
    stunFoe(w, i, 20);
    expect(w.area.shape[0]).toBe(0);
    expect(events(w)).toEqual([
      [EV.status, i, STATUS.stun],
      [EV.interrupt, i, 0],
    ]);
  });

  it('are never bosses: those get slower instead and go on with their attack', () => {
    const w = world();
    const i = walker(w, { kind: KIND.giratina });
    startFoeArea(w, i, AREA_SHAPE.circle, 0, 0, 0, 900, 0, 40, 50, typeCode('bug'));
    for (const ailment of ['freeze', 'sleep'] as const) {
      w.foe.slowT[i] = w.foe.slowPct[i] = 0;
      afflictFoe(w, i, ailment);
      expect([w.foe.freezeT[i], w.foe.sleepT[i], w.foe.immuneT[i]]).toEqual([0, 0, 0]);
      expect(w.foe.slowPct[i]).toBe(30);
    }
    confuseFoe(w, i);
    expect(w.foe.confuseT[i]).toBe(0);
    expect(w.area.shape[0]).toBe(AREA_SHAPE.circle);
  });
});

describe('other problems of foes', () => {
  it('confused ones wander for 60 ticks', () => {
    const w = world();
    const i = walker(w);
    confuseFoe(w, i);
    let towards = 0;
    ticks(w, 60, () => {
      if (w.foe.px[i]! - w.foe.x[i]! >= PACE - 1) towards++;
    });
    expect(towards).toBeLessThan(60);
    expect(w.foe.confuseT[i]).toBe(1);
    ticks(w, 1);
    expect(w.foe.confuseT[i]).toBe(0);
    // Once it has thought again.
    ticks(w, 3);
    expect(steps(w, i, 1)[0]).toBeGreaterThan(30);
  });

  it('burnt and weakened ones deal less', () => {
    const w = world();
    const i = walker(w);
    const seen = [strengthOf(w, i)];
    burnFoe(w, i);
    seen.push(strengthOf(w, i));
    weakenFoe(w, i);
    seen.push(strengthOf(w, i));
    w.foe.burnT[i] = 0;
    seen.push(strengthOf(w, i));
    expect(seen).toEqual([100, 80, 60, 75]);
  });

  it.each([
    ['burn', 228],
    ['paralysis', 595],
    ['freeze', 9999],
    ['poison', 436],
    ['toxic', 1],
  ] as const)('%s and the immunity of species %i', (ailment, species) => {
    const w = world();
    const i = walker(w, { species });
    // Nobody among the foes is an Ice type, so an unknown one stands for "not immune".
    afflictFoe(w, i, ailment);
    const got = ['burnT', 'poisonT', 'slowT', 'freezeT'] as const;
    const any = got.some((name) => w.foe[name][i] !== 0);
    expect(any).toBe(ailment === 'freeze');
  });

  it('a new foe in the same place has none of them', () => {
    const w = world();
    const i = walker(w);
    burnFoe(w, i);
    crackFoe(w, i);
    stunFoe(w, i, 30);
    w.foe.kind[i] = 0;
    expect(walker(w)).toBe(i);
    const left = FOE.filter((name) => /T$/.test(name) && w.foe[name][i] !== 0);
    expect(left).toEqual([]);
  });
});

describe('your status', () => {
  it.each([
    ['burn', 192, 6, 2],
    ['poison', 192, 12, 2],
    ['toxic', 192, 12, 3],
    ['burn', 60, 6, 1],
  ] as const)('%s with %i HP: %i times %i', (ailment, hp, times, loss) => {
    const w = world({ hp, stats: { ...fixtureHero().stats, hp } });
    ticks(w, 7);
    afflictHero(w, ailment);
    expect(events(w)).toEqual([[EV.status, YOU, STATUS[ailment]]]);
    ticks(w, 500);
    expect([w.h[H.hp], w.h[H.taken], w.h[H.toxic]]).toEqual([hp - times * loss, times * loss, 0]);
  });

  it.each([
    ['paralysis', 61, 180],
    ['freeze', 52, 90],
  ] as const)('%s leaves a pace of %i for %i ticks', (ailment, pace, length) => {
    const w = world();
    afflictHero(w, ailment);
    const all: number[] = [];
    const right = 1 << 8;
    for (let t = 0; t < length + 1; t++) {
      w.h[H.x] = 10_000;
      stepWorld(w, right);
      all.push(w.h[H.x]! - w.h[H.px]!);
    }
    expect(all).toEqual([...Array(length).fill(pace), 88]);
  });

  it('never takes control away', () => {
    const w = world();
    const before = w.m.slice();
    for (const ailment of ['sleep', 'confusion'] satisfies AilmentId[]) afflictHero(w, ailment);
    expect(w.m).toEqual(before);
  });

  it('spares the types that are immune', () => {
    const w = world({ types: ['fire', 'steel'] });
    for (const ailment of ['burn', 'poison', 'toxic'] as const) afflictHero(w, ailment);
    expect([w.h[H.burnT], w.h[H.poisonT], w.h[H.toxic]]).toEqual([0, 0, 0]);
    const ice = world({ types: ['ice'] });
    for (let n = 0; n < 3; n++) chillHero(ice);
    expect(ice.h[H.slowT]).toBe(0);
  });

  it('comes from the type of the attack', () => {
    const left = (type: 'fire' | 'poison' | 'electric' | 'ice' | 'water') => {
      const w = world();
      for (let n = 0; n < 3; n++) typeOnHero(w, typeCode(type));
      return [w.h[H.burnT], w.h[H.poisonT], w.h[H.slowPct]];
    };
    expect(left('fire')).toEqual([180, 0, 0]);
    expect(left('poison')).toEqual([0, 360, 0]);
    expect(left('electric')).toEqual([0, 0, 30]);
    expect(left('ice')).toEqual([0, 0, 40]);
    expect(left('water')).toEqual([0, 0, 0]);
  });
});
