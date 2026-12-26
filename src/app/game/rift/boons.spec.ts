/** Every boon does what its card says, with the number of its rank. */
import {
  ROLL,
  areasOf,
  buttons,
  eventsOf,
  foeAt,
  hit,
  modsOf,
  stage,
  wait,
} from '../../../testing/rift-build';
import type { PokemonType } from '../../core/utils/type-chart';
import { startFoeArea } from './areas';
import { SOURCE } from './boon-moves';
import { BOON_IDS, BOON_VALUES, DODGE_BOON_EVERY, FAMILIES, familyOf, partOf } from './boons';
import { AREA_SHAPE, typeCode } from './codes';
import { shareOf } from './damage';
import { hitHero } from './effects';
import { EV } from './events';
import { TILE, idiv } from './fixed';
import { ARCHETYPES } from './foes';
import { NO_MODS } from './mods';
import type { BoonId, Mods, RiftMove } from './types';
import { isWindingUp } from './warnings';
import { FOE_CAP, H, stepWorld, type World } from './world';

const RANKS = [1, 2] as const;
const JOLTIK = 595;
const BUG = typeCode('bug');

type Rule = (
  w: World,
  value: number,
  make: (moves?: readonly Partial<RiftMove>[]) => World,
) => void;

/** One test per rank: a stage with nothing but this boon, and its number. */
function rule(id: BoonId, name: string, check: Rule): void {
  it.each(RANKS)(`${id}: ${name} (★%i)`, (rank) => {
    const make = (moves: readonly Partial<RiftMove>[] = []) => stage(modsOf([id], [], rank), moves);
    check(make(), BOON_VALUES[id][rank - 1]!, make);
  });
}

const damageOf = (w: World): number[] =>
  eventsOf(w)
    .filter(([code, who]) => (code === EV.hit || code === EV.crit) && who >= 0)
    .map(([, , value]) => value);

/** Damage of the same hit, with the same luck, without any boon. */
function plainDamage(slot: number, prepare?: (w: World, i: number) => void): number {
  const w = stage(modsOf([]));
  const i = foeAt(w, 2, 0);
  prepare?.(w, i);
  hit(w, i, slot);
  return damageOf(w)[0]!;
}

function expectMore(w: World, slot: number, pct: number, prepare?: (w: World, i: number) => void) {
  const i = foeAt(w, 2, 0);
  prepare?.(w, i);
  hit(w, i, slot);
  expect(damageOf(w)[0]).toBe(shareOf(plainDamage(slot, prepare), (100 + pct) * 10));
}

/** As soon as the boons of the dodge can work again. */
function rollAgain(w: World): void {
  wait(w, DODGE_BOON_EVERY);
  stepWorld(w, ROLL);
}

const typed = (type: PokemonType): Partial<RiftMove>[] => [0, 1, 2, 3].map(() => ({ type }));

describe('the table', () => {
  it('has four boons in each of six families, and ★2 is half as much again', () => {
    expect(BOON_IDS).toHaveLength(24);
    for (const family of FAMILIES) {
      const own = BOON_IDS.filter((id) => familyOf(id) === family);
      expect(own.map(partOf)).toEqual(['first', 'others', 'dodge', 'passive']);
    }
    for (const id of BOON_IDS) {
      const [one, two] = BOON_VALUES[id];
      expect(two, id).toBe(Math.ceil(one * 1.5));
    }
  });
});

describe('Fire', () => {
  rule('fire-first', 'attack 1 burns, and burns take more', (w, value) => {
    const i = foeAt(w, 2, 0);
    hit(w, i, 1);
    expect(w.foe.burnT[i]).toBe(0);
    hit(w, i, 0);
    expect(w.foe.burnT[i]).toBe(180);
    const losses: number[] = [];
    for (let t = 0; t < 30; t++) {
      stepWorld(w, 0);
      losses.push(...eventsOf(w, EV.loss).map(([, , hp]) => hp));
    }
    // A ninety-sixth of 9,600 HP is 100.
    expect(losses).toEqual([100 + value]);
  });

  /** HP that a burn of `ticks` takes from a foe in place `i` with so many HP. */
  function burnt(mods: Mods, hp: number, i: number, ticks: number): number {
    const w = stage(mods);
    for (let n = 0; n <= i; n++) foeAt(w, 5, 0, hp);
    let lost = 0;
    for (let t = 0; t < ticks; t++) {
      // Never fallen and always on fire, so that only the clock decides.
      w.foe.hp[i] = hp;
      w.foe.burnT[i] = 9;
      stepWorld(w, 0);
      lost += hp - w.foe.hp[i]!;
    }
    return lost;
  }

  it.each(['swarmer', 'runner', 'shooter'] as const)(
    'fire-first: one burn takes more from a %s of zone 1, although it loses 1 HP at a time',
    (kind) => {
      const { hp } = ARCHETYPES[kind];
      for (const i of [0, 1, 17, 29, FOE_CAP - 1]) {
        const plain = burnt(NO_MODS, hp, i, 180);
        expect(plain).toBe(6);
        for (const rank of RANKS)
          expect(burnt(modsOf(['fire-first'], [], rank), hp, i, 180)).toBeGreaterThan(plain);
      }
    },
  );

  rule(
    'fire-first',
    'in the long run the burns take exactly as much more as it says',
    (_, value) => {
      const rank = value === BOON_VALUES['fire-first'][0] ? 1 : 2;
      const mods = modsOf(['fire-first'], [], rank);
      // A hundred losses of 1 HP each without the boon, and of 2 HP.
      expect(burnt(mods, 60, 3, 3000)).toBe(100 + value);
      expect(burnt(mods, 196, 3, 3000)).toBe(2 * (100 + value));
    },
  );

  rule('fire-others', 'attacks 2–4 leave a patch that burns', (w, value) => {
    const i = foeAt(w, 2, 0);
    stepWorld(w, buttons(1));
    expect(areasOf(w, SOURCE.firePatch)).toEqual([]);
    stepWorld(w, buttons(2));
    const [patch] = areasOf(w, SOURCE.firePatch);
    expect([w.area.x[patch!], w.area.y[patch!]]).toEqual([w.foe.x[i], w.foe.y[i]]);
    expect(w.attacks[SOURCE.firePatch]).toMatchObject({ type: 'fire', power: value });
    expect(w.foe.burnT[i]).toBeGreaterThan(0);
    // Once and no more, although it can be seen for half a second.
    w.foe.burnT[i] = 0;
    wait(w, 28);
    expect(areasOf(w, SOURCE.firePatch)).toEqual([patch]);
    wait(w, 1);
    expect([areasOf(w, SOURCE.firePatch).length, w.foe.burnT[i]]).toEqual([0, 0]);
  });

  rule('fire-dodge', 'the dodge leaves a trail along its way', (w, value) => {
    const [near, behind] = [foeAt(w, 2, 0), foeAt(w, -2, 0)];
    const x = w.h[H.x]!;
    stepWorld(w, ROLL);
    const [trail] = areasOf(w, SOURCE.fireTrail);
    expect(w.area.shape[trail!]).toBe(AREA_SHAPE.lane);
    expect([w.area.x[trail!], w.area.heading[trail!], w.area.a[trail!]]).toEqual([x, 0, 12 * 205]);
    expect(w.attacks[SOURCE.fireTrail]!.power).toBe(value);
    expect([w.foe.burnT[near]! > 0, w.foe.burnT[behind]! > 0]).toEqual([true, false]);
    wait(w, 60);
    expect(areasOf(w, SOURCE.fireTrail)).toEqual([trail]);
  });

  rule('fire-passive', 'more damage to burning foes only', (w, value, make) => {
    expectMore(w, 1, value, (one, i) => (one.foe.burnT[i] = 50));
    expectMore(make(), 1, 0);
  });
});

describe('Electric', () => {
  /** How often a hit of `slot` jumps, among more foes than it can reach. */
  function jumpsOf(w: World, slot: number): number {
    const i = foeAt(w, 2, 0);
    for (let n = 0; n < 7; n++) foeAt(w, 2 + n * 0.1, 1);
    hit(w, i, slot);
    const [first, ...others] = damageOf(w);
    // Half of a hit, whatever the luck of it was.
    for (const damage of others) expect(damage).toBeLessThan(first!);
    return eventsOf(w, EV.jump).length;
  }

  rule('electric-first', 'attack 1 jumps on', (w, value, make) => {
    expect(jumpsOf(w, 0)).toBe(value);
    expect(jumpsOf(make(), 1)).toBe(0);
    expect(jumpsOf(make(typed('electric')), 0)).toBe(2 + value);
  });

  rule('electric-others', 'attacks 2–4 jump on', (w, value, make) => {
    expect(jumpsOf(w, 3)).toBe(value);
    expect(jumpsOf(make(), 0)).toBe(0);
    expect(jumpsOf(make(typed('electric')), 1)).toBe(2 + value);
  });

  it('a hit jumps only once per cast', () => {
    const w = stage(modsOf(['electric-others']), [{}, { shape: 'ring' }]);
    for (let n = 0; n < 6; n++) foeAt(w, 2, n * 0.2);
    stepWorld(w, buttons(2));
    expect(eventsOf(w, EV.jump)).toHaveLength(BOON_VALUES['electric-others'][0]);
  });

  rule('electric-dodge', 'so many hits after a dodge paralyse', (w, value) => {
    const spider = foeAt(w, 2, 2, 9600, JOLTIK);
    const foes = Array.from({ length: value + 1 }, () => foeAt(w, 2, 0));
    hit(w, foes[0]!, 0);
    expect(w.foe.slowPct[foes[0]!]).toBe(0);
    stepWorld(w, ROLL);
    // Who cannot be paralysed does not use one up.
    hit(w, spider, 0);
    for (const i of foes) hit(w, i, 0);
    expect(foes.map((i) => w.foe.slowPct[i])).toEqual([...foes.slice(1).map(() => 50), 0]);
    expect([w.foe.slowPct[spider], w.h[H.nextHit]]).toEqual([0, 0]);
  });

  rule('electric-passive', 'shorter cooldowns', (_, value, make) => {
    const w = make([{ cooldown: 200 }]);
    stepWorld(w, buttons(1));
    expect(w.h[H.cd0]).toBe(200 - 2 * value);
  });
});

describe('Ice', () => {
  rule('ice-first', 'attack 1 chills more', (w, value, make) => {
    const i = foeAt(w, 2, 0);
    hit(w, i, 1);
    expect(w.foe.chill[i]).toBe(0);
    hit(w, i, 0);
    expect(w.foe.chill[i]).toBe(value);
    const icy = make(typed('ice'));
    const other = foeAt(icy, 2, 0);
    hit(icy, other, 0);
    // The third chill freezes.
    const frozen = value + 1 >= 3;
    expect([icy.foe.chill[other], icy.foe.freezeT[other]! > 0]).toEqual([
      frozen ? 0 : value + 1,
      frozen,
    ]);
  });

  rule('ice-others', 'attacks 2–4 chill more', (w, value) => {
    const i = foeAt(w, 2, 0);
    hit(w, i, 0);
    expect(w.foe.chill[i]).toBe(0);
    hit(w, i, 2);
    const frozen = value >= 3;
    expect([w.foe.chill[i], w.foe.freezeT[i]! > 0]).toEqual([frozen ? 0 : value, frozen]);
  });

  rule('ice-dodge', 'the dodge leaves a ring around its start', (w, value) => {
    const [out, at] = [foeAt(w, 0, 2), foeAt(w, 0, 0)];
    const x = w.h[H.x]!;
    stepWorld(w, ROLL);
    const [ring] = areasOf(w, SOURCE.iceRing);
    expect([w.area.shape[ring!], w.area.x[ring!]]).toEqual([AREA_SHAPE.ring, x]);
    expect(w.attacks[SOURCE.iceRing]!.power).toBe(value);
    expect([w.foe.chill[out], w.foe.chill[at]]).toEqual([1, 0]);
  });

  rule('ice-passive', 'more damage to slowed, chilled and stopped foes', (_, value, make) => {
    expectMore(make(), 0, value, (w, i) => (w.foe.slowT[i] = 50));
    expectMore(make(), 0, value, (w, i) => (w.foe.chillT[i] = 50));
    expectMore(make(), 0, value, (w, i) => (w.foe.freezeT[i] = 50));
    expectMore(make(), 0, value, (w, i) => (w.foe.stunT[i] = 50));
    expectMore(make(), 0, 0);
  });
});

describe('Water', () => {
  rule('water-first', 'attack 1 breaks off attacks close to you', (w, value, make) => {
    const about = (world: World, x: number, y: number) => {
      const i = foeAt(world, x, y);
      startFoeArea(world, i, AREA_SHAPE.circle, 0, 0, 0, 500, 0, 40, 50, BUG);
      return i;
    };
    const i = about(w, 2.5, 0);
    hit(w, i, 1);
    expect([w.foe.pushT[i], isWindingUp(w, i)]).toEqual([0, true]);
    hit(w, i, 0);
    expect([w.foe.pushT[i], w.foe.pushH[i], isWindingUp(w, i)]).toEqual([value, 0, false]);
    // Whoever does not strike stays within reach of your attacks.
    const calm = foeAt(w, 0, 1.5);
    hit(w, calm, 0);
    expect(w.foe.pushT[calm]).toBe(0);
    const far = about(w, -2.51, 0);
    hit(w, far, 0);
    expect([w.foe.pushT[far], isWindingUp(w, far)]).toEqual([0, true]);
    const wet = make(typed('water'));
    const other = about(wet, 0, 1.5);
    hit(wet, other, 0);
    expect([wet.foe.pushT[other], wet.foe.pushH[other]]).toEqual([8 + value, 64]);
    const own = foeAt(wet, 0, -2);
    hit(wet, own, 0);
    expect(wet.foe.pushT[own]).toBe(8);
  });

  rule('water-others', 'larger attacks 2–4', (_, value, make) => {
    const w = make([{}, {}, { shape: 'shot' }]);
    foeAt(w, 2, 0);
    for (const attack of [1, 2, 4]) stepWorld(w, buttons(attack));
    const [first] = areasOf(w, 0);
    const [second] = areasOf(w, 1);
    expect(w.area.a[first!]).toBe(2.5 * TILE);
    expect(w.area.a[second!]).toBe(idiv(2.5 * TILE * (100 + value), 100));
    expect(w.shot.r[0]).toBe(idiv(160 * (100 + value), 100));
  });

  rule('water-dodge', 'the dodge sends a wave the other way', (w, value) => {
    const [behind, ahead] = [foeAt(w, -2, 0), foeAt(w, 2, 0)];
    stepWorld(w, ROLL);
    const [wave] = areasOf(w, SOURCE.backWave);
    expect([w.area.shape[wave!], w.area.heading[wave!]]).toEqual([AREA_SHAPE.lane, 128]);
    expect(w.attacks[SOURCE.backWave]!.power).toBe(value);
    expect([w.foe.pushT[behind]! > 0, w.foe.pushT[ahead]! > 0]).toEqual([true, false]);
  });

  rule('water-passive', 'a push into a wall hurts, once per push', (w, value) => {
    const i = foeAt(w, 0, 0);
    // Two tiles from the right wall.
    w.foe.x[i] = 18 * TILE;
    w.foe.pushT[i] = 30;
    let hurt = 0;
    for (let t = 0; t < 30; t++) {
      stepWorld(w, 0);
      hurt += damageOf(w).length;
    }
    expect([hurt, w.foe.hp[i]]).toEqual([1, 9600 - value]);
    // Along a wall it slides on and is not hurt.
    w.foe.pushH[i] = 64;
    w.foe.pushT[i] = 10;
    wait(w, 10);
    expect(w.foe.hp[i]).toBe(9600 - value);
  });
});

describe('Grass', () => {
  rule('grass-first', 'attack 1 heals per foe it hits', (w, value) => {
    const foes = [foeAt(w, 2, 0), foeAt(w, 2, 1, 1)];
    w.h[H.hp] = 50;
    hit(w, foes[0]!, 1);
    expect(w.h[H.healFrac]).toBe(0);
    // One that falls counts too.
    for (const i of foes) hit(w, i, 0);
    expect((w.h[H.hp]! - 50) * 100 + w.h[H.healFrac]!).toBe(2 * value);
  });

  rule('grass-others', 'attacks 2–4 slow by 30 %', (w, value, make) => {
    const i = foeAt(w, 2, 0);
    hit(w, i, 0);
    expect(w.foe.slowPct[i]).toBe(0);
    hit(w, i, 1);
    expect([w.foe.slowPct[i], w.foe.slowT[i]]).toEqual([30, value + 1]);
    // An attack that slows anyway does so for longer.
    const earthy = make(typed('ground'));
    const other = foeAt(earthy, 2, 0);
    hit(earthy, other, 1);
    expect(earthy.foe.slowT[other]).toBe(60 + value + 1);
  });

  rule('grass-dodge', 'the dodge plants a seed patch where it started', (w, value) => {
    const i = foeAt(w, 0, 1);
    const x = w.h[H.x]!;
    w.h[H.hp] = 50;
    stepWorld(w, ROLL);
    const [patch] = areasOf(w, SOURCE.seedPatch);
    expect([w.area.shape[patch!], w.area.x[patch!]]).toEqual([AREA_SHAPE.circle, x]);
    expect(w.attacks[SOURCE.seedPatch]).toMatchObject({ type: 'grass', power: value });
    expect(w.foe.slowPct[i]).toBe(30);
    expect(w.h[H.healFrac]).toBeGreaterThan(0);
    wait(w, 100);
    expect(areasOf(w, SOURCE.seedPatch)).toEqual([patch]);
    wait(w, 20);
    expect(areasOf(w, SOURCE.seedPatch)).toEqual([]);
  });

  rule('grass-passive', 'more maximum HP', (w, value) => {
    expect(w.h[H.maxHp]).toBe(idiv(160 * (100 + value), 100));
  });
});

describe('Rock', () => {
  rule('rock-first', 'attack 1 deals more', (_, value, make) => {
    expectMore(make(), 0, value);
    expectMore(make(), 1, 0);
  });

  rule('rock-others', 'attacks 2–4 stun', (w, value) => {
    const i = foeAt(w, 2, 0);
    hit(w, i, 0);
    expect(w.foe.stunT[i]).toBe(0);
    hit(w, i, 3);
    expect(w.foe.stunT[i]).toBe(value + 1);
  });

  rule('rock-dodge', 'the dodge gives a shield, and the next one only fills it up', (w, value) => {
    const full = idiv(160 * value, 100);
    stepWorld(w, ROLL);
    expect(w.h[H.shield]).toBe(full);
    w.h[H.shield] = 1;
    rollAgain(w);
    expect(w.h[H.shield]).toBe(full);
    rollAgain(w);
    expect(w.h[H.shield]).toBe(full);
    // A larger one stays.
    w.h[H.shield] = 20;
    rollAgain(w);
    expect(w.h[H.shield]).toBe(20);
  });

  it.each(RANKS)(
    'rock-dodge: the set makes room for other shields, not for this one (★%i)',
    (rank) => {
      const w = stage(modsOf(['rock-dodge', 'rock-first', 'rock-passive'], [], rank));
      expect(w.hero.mods.sets).toEqual({ rock: 2 });
      const shields = [0, 1, 2, 3].map(() => {
        rollAgain(w);
        return w.h[H.shield];
      });
      const full = idiv(160 * BOON_VALUES['rock-dodge'][rank - 1]!, 100);
      expect(shields).toEqual([full, full, full, full]);
    },
  );

  rule('rock-passive', 'less damage taken', (w, value) => {
    const lost = (one: World): number => {
      hitHero(one, 9999, BUG, 90, 100);
      return one.h[H.taken]!;
    };
    expect(lost(w)).toBe(shareOf(lost(stage(modsOf([]))), (100 - value) * 10));
  });
});

describe('the boons of the dodge', () => {
  /** What each of them leaves in the world when it works. */
  const traces: readonly (readonly [BoonId, (w: World) => number])[] = [
    ['fire-dodge', (w) => areasOf(w, SOURCE.fireTrail).length],
    ['electric-dodge', (w) => w.h[H.nextHit]!],
    ['ice-dodge', (w) => areasOf(w, SOURCE.iceRing).length],
    ['water-dodge', (w) => areasOf(w, SOURCE.backWave).length],
    ['grass-dodge', (w) => areasOf(w, SOURCE.seedPatch).length],
    ['rock-dodge', (w) => w.h[H.shield]!],
  ];

  it.each(traces)('%s works at most every 4 seconds, however often you roll', (id, trace) => {
    expect(DODGE_BOON_EVERY).toBe(240);
    const w = stage(modsOf([id]));
    const worked: number[] = [];
    let rolls = 0;
    for (let t = 0; t < 600; t++) {
      w.area.shape.fill(0);
      w.h[H.nextHit] = w.h[H.shield] = 0;
      // Lets go in between, because a held button rolls only once.
      stepWorld(w, t % 2 ? 0 : ROLL);
      if (eventsOf(w, EV.dodge).length > 0) rolls++;
      if (trace(w) > 0) worked.push(t);
    }
    expect(rolls).toBeGreaterThan(9);
    expect(worked).toHaveLength(3);
    for (const n of [1, 2]) expect(worked[n]! - worked[n - 1]!).toBeGreaterThanOrEqual(240);
  });
});

describe('foes that are held up', () => {
  /** Ticks until a pause of 100 is over. */
  function pause(boons: BoonId[], hold: (w: World, i: number) => void): number {
    const w = stage(modsOf(boons));
    const i = foeAt(w, 4, 0);
    w.foe.cd[i] = 100;
    hold(w, i);
    let ticks = 0;
    while (w.foe.cd[i]! > 0) {
      stepWorld(w, 0);
      ticks++;
    }
    return ticks;
  }
  const slow = (w: World, i: number) => {
    w.foe.slowPct[i] = 30;
    w.foe.slowT[i] = 999;
  };
  const stun = (w: World, i: number) => (w.foe.stunT[i] = 41);
  const push = (w: World, i: number) => (w.foe.pushT[i] = 10);

  it('wait longer for their next attack, but only with a boon that holds them up', () => {
    expect([slow, stun, push].map((hold) => pause([], hold))).toEqual([100, 100, 100]);
    expect(pause(['fire-first'], slow)).toBe(100);
    expect(pause(['grass-others'], slow)).toBeGreaterThanOrEqual(140);
    expect(pause(['grass-others'], slow)).toBeLessThanOrEqual(144);
    expect(pause(['rock-others'], stun)).toBe(140);
    expect(pause(['water-first'], push)).toBe(110);
  });
});
