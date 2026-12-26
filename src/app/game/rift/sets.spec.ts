/** What two and four boons of a family do on top of the boons themselves. */
import {
  FOE_HP,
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
import { fixtureHero, roomFrom } from '../../../testing/rift-replay';
import { SOURCE } from './boon-moves';
import { SET_VALUES, boonValue } from './boons';
import { typeCode } from './codes';
import { hitHero } from './effects';
import { EV, STATUS, YOU } from './events';
import { idiv } from './fixed';
import { drain, loseFoeHp, loseHeroHp, shieldMost } from './health';
import { NO_MODS } from './mods';
import type { BoonId, FamilyId, Mods, RiftMove } from './types';
import { H, createWorld, outcome, stepWorld, type World } from './world';

/** The set alone, without the boons that make it. */
const only = (family: FamilyId, size: 2 | 4, over: Partial<Mods> = {}): Mods => ({
  ...NO_MODS,
  sets: { [family]: size },
  ...over,
});
const world = (family: FamilyId, size: 2 | 4, moves?: readonly Partial<RiftMove>[]) =>
  stage(only(family, size), moves);
const BUG = typeCode('bug');

describe('Fire', () => {
  it('2: burns last twice as long', () => {
    const w = world('fire', 2, [{ type: 'fire' }]);
    const i = foeAt(w, 2, 0);
    hit(w, i, 0);
    expect(w.foe.burnT[i]).toBe(360);
  });

  /** A foe that has nearly fallen, two around it and one far away. */
  function burning(w: World, burns: boolean) {
    const [middle, ...near] = [foeAt(w, 5, 0, 1), foeAt(w, 5, 1), foeAt(w, 6, 0)];
    const far = foeAt(w, 9, 0);
    w.foe.burnT[middle] = burns ? 100 : 0;
    return { middle, near, far };
  }

  it('4: a burning foe bursts when it falls, and sets those around it on fire', () => {
    const w = world('fire', 4);
    const { middle, near, far } = burning(w, true);
    hit(w, middle, 0);
    expect(areasOf(w, SOURCE.burst)).toHaveLength(1);
    expect(w.attacks[SOURCE.burst]!.power).toBe(SET_VALUES.fire4);
    stepWorld(w, 0);
    for (const i of near)
      expect([w.foe.burnT[i]! > 0, w.foe.hp[i]! < FOE_HP]).toEqual([true, true]);
    expect(w.foe.hp[far]).toBe(FOE_HP);
  });

  it('4: one that does not burn just falls', () => {
    const w = world('fire', 4);
    hit(w, burning(w, false).middle, 0);
    expect(areasOf(w, SOURCE.burst)).toEqual([]);
  });

  it('4: a burst can set off the next one, and that ends', () => {
    const w = world('fire', 4);
    // A row in which each reaches only the next, and all of them burn already.
    const row = Array.from({ length: 7 }, (_, n) => foeAt(w, 0, n - 4, 1));
    for (const i of row) {
      w.foe.burnT[i] = 100;
      w.foe.freezeT[i] = 100;
    }
    hit(w, row[0]!, 0);
    let bursts = 0;
    // Before a burn takes the last HP of anybody.
    for (let t = 0; t < 20; t++) {
      stepWorld(w, 0);
      bursts = Math.max(bursts, areasOf(w, SOURCE.burst).length);
    }
    expect(bursts).toBeGreaterThan(1);
    expect([w.h[H.alive], w.h[H.kills]]).toEqual([0, 7]);
    expect(areasOf(w, SOURCE.burst)).toEqual([]);
  });
});

describe('Electric', () => {
  it('2: jumps deal nearly as much as the hit', () => {
    const jumped = (mods: Mods): number => {
      const w = stage(mods, [{ type: 'electric' }]);
      const [i, other] = [foeAt(w, 2, 0), foeAt(w, 2, 1)];
      hit(w, i, 0);
      return FOE_HP - w.foe.hp[other]!;
    };
    const whole = 2 * jumped(NO_MODS);
    const part = (whole * SET_VALUES.electric2) / 100;
    expect(Math.abs(jumped(only('electric', 2)) - part)).toBeLessThanOrEqual(1);
  });

  it('4: a bolt on the nearest foe every 300 ticks, and it waits for one in range', () => {
    const w = world('electric', 4);
    wait(w, 50);
    expect(w.area.shape.some(Boolean)).toBe(false);
    const near = foeAt(w, 0, 2);
    const ticks: number[] = [];
    for (let t = 0; t < 700; t++) {
      stepWorld(w, 0);
      const [bolt] = areasOf(w, SOURCE.bolt);
      if (bolt !== undefined && w.area.active[bolt] === 5) ticks.push(t);
    }
    expect(ticks).toEqual([0, 300, 600]);
    expect(w.foe.hp[near]).toBeLessThan(FOE_HP);
  });
});

describe('Ice', () => {
  it('2: foes stay frozen longer', () => {
    const w = world('ice', 2, [{ type: 'ice' }]);
    const i = foeAt(w, 2, 0);
    for (let n = 0; n < 3; n++) hit(w, i, 0);
    expect(w.foe.freezeT[i]).toBe(60 + SET_VALUES.ice2 + 1);
  });

  it('4: a frozen foe shatters, but a shatter makes no other', () => {
    const w = world('ice', 4);
    const row = [0, 1, 2].map((n) => foeAt(w, 5, n * 1.25, 1));
    const tough = foeAt(w, 6, 0);
    for (const i of row) w.foe.freezeT[i] = 100;
    hit(w, row[0]!, 0);
    expect(areasOf(w, SOURCE.shatter)).toHaveLength(1);
    stepWorld(w, 0);
    expect(w.foe.chill[tough]).toBe(1);
    wait(w, 10);
    // The second one falls to the first, and that is the end of it.
    expect(row.map((i) => w.foe.kind[i] !== 0)).toEqual([false, false, true]);
  });

  it('4: one that is only chilled does not', () => {
    const w = world('ice', 4);
    const i = foeAt(w, 2, 0, 1);
    w.foe.chill[i] = 2;
    w.foe.chillT[i] = 50;
    hit(w, i, 0);
    expect(areasOf(w, SOURCE.shatter)).toEqual([]);
  });
});

describe('Water', () => {
  it('2: pushes are half as long again', () => {
    const w = world('water', 2, [{ type: 'water' }]);
    const i = foeAt(w, 2, 0);
    hit(w, i, 0);
    expect(w.foe.pushT[i]).toBe(12);
  });

  it('4: every third attack sends a wave at the target', () => {
    const w = stage(only('water', 4), [{ cooldown: 1 }, {}, {}, {}]);
    const i = foeAt(w, 0, 2);
    w.foe.stunT[i] = 999;
    const waves: number[] = [];
    for (let n = 1; n <= 7; n++) {
      wait(w, 10, 0);
      stepWorld(w, buttons(1));
      const [wave] = areasOf(w, SOURCE.wave);
      if (wave !== undefined) waves.push(n);
      if (wave !== undefined) expect(w.area.heading[wave]).toBe(64);
    }
    expect(waves).toEqual([3, 6]);
    expect(w.foe.hp[i]).toBeLessThan(FOE_HP);
  });
});

describe('Grass', () => {
  it('2: every healing is stronger', () => {
    const w = stage(only('grass', 2, { healPct: 100 + SET_VALUES.grass2 }));
    w.h[H.hp] = 50;
    drain(w, 100, 4);
    expect((w.h[H.hp]! - 50) * 100 + w.h[H.healFrac]!).toBe(4 * (100 + SET_VALUES.grass2));
  });

  it.each([1, 2] as const)('2: and it reaches the smallest healing too (★%i)', (rank) => {
    /** Hundredths of a HP that 100 hits of attack 1 bring back. */
    const healed = (boons: BoonId[]): number => {
      const w = stage(modsOf(boons, [], rank));
      const i = foeAt(w, 2, 0);
      w.h[H.hp] = 50;
      for (let n = 0; n < 100; n++) {
        w.foe.hp[i] = FOE_HP;
        hit(w, i, 0);
      }
      return (w.h[H.hp]! - 50) * 100 + (w.h[H.healFrac]! % 100);
    };
    const value = boonValue('grass-first', rank);
    expect(healed(['grass-first'])).toBe(100 * value);
    expect(healed(['grass-first', 'grass-others'])).toBe(value * (100 + SET_VALUES.grass2));
  });

  it('4: once per run you get up again, and nothing hurts for a moment', () => {
    const w = world('grass', 4);
    w.h[H.burnT] = w.h[H.poisonT] = 100;
    w.h[H.toxic] = 1;
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    const hp = idiv(160 * SET_VALUES.grass4, 100);
    expect([outcome(w), w.h[H.hp], w.h[H.revived]]).toEqual(['running', hp, 1]);
    expect([w.h[H.burnT], w.h[H.poisonT], w.h[H.toxic]]).toEqual([0, 0, 0]);
    expect(eventsOf(w, EV.revive)).toEqual([[EV.revive, YOU, hp]]);
    expect(eventsOf(w, EV.down)).toEqual([]);
    expect(hitHero(w, 9999, BUG, 90, 100)).toBe(false);
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    expect(outcome(w)).toBe('down');
  });

  it('4: not in a run in which it has happened already', () => {
    const w = stage(only('grass', 4), [], { revived: true });
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    expect(outcome(w)).toBe('down');
  });

  it('4: the last foe may fall in the same tick', () => {
    const room = roomFrom(['######', '#@..o#', '######'], {
      waves: [{ foes: [{ kind: 'swarmer', species: 10, hole: 0 }] }],
    });
    const w = createWorld(room, fixtureHero({ mods: only('grass', 4) }), 'last');
    while (w.h[H.alive] === 0) stepWorld(w, 0);
    loseFoeHp(w, w.foe.kind.findIndex(Boolean), 9999);
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    // Whoever plays on after the room can read that it is used up.
    expect([outcome(w), w.h[H.revived], w.h[H.hp]! > 0]).toEqual(['cleared', 1, true]);
  });
});

describe('Rock', () => {
  it('2: every wave starts with a shield, and shields may be larger', () => {
    const room = roomFrom(['######', '#@..o#', '######'], {
      waves: [{ foes: [] }, { foes: [] }, { foes: [] }],
    });
    const w = createWorld(room, fixtureHero({ mods: only('rock', 2) }), 'waves');
    stepWorld(w, 0);
    expect(w.h[H.shield]).toBe(8);
    stepWorld(w, 0);
    expect(w.h[H.shield]).toBe(16);
    expect(shieldMost(w)).toBe(15 + SET_VALUES.rock2);
    // Steel attacks fill it up to their own limit, set or not.
    const steel = world('rock', 2, [{ type: 'steel', cooldown: 0 }]);
    wait(steel, 60, buttons(1));
    expect(steel.h[H.shield]).toBe(4);
  });

  it('4: a shield that breaks stuns everybody near you', () => {
    const w = world('rock', 4);
    const [near, far] = [foeAt(w, 2, 1), foeAt(w, 3, 3)];
    w.h[H.shield] = 200;
    hitHero(w, 9999, BUG, 40, 100);
    expect(w.foe.stunT[near]).toBe(0);
    w.h[H.shield] = 1;
    w.h[H.invulnT] = 0;
    w.evN = 0;
    hitHero(w, 9999, BUG, 40, 100);
    expect([w.foe.stunT[near], w.foe.stunT[far]]).toEqual([SET_VALUES.rock4 + 1, 0]);
    expect(eventsOf(w, EV.status)).toEqual([[EV.status, near, STATUS.stun]]);
    // Without a shield there is nothing to break.
    w.foe.stunT[near] = w.foe.immuneT[near] = w.h[H.invulnT] = 0;
    hitHero(w, 9999, BUG, 40, 100);
    expect(w.foe.stunT[near]).toBe(0);
  });
});

it('sets do nothing by themselves while nobody is there', () => {
  const sets = { fire: 4, electric: 4, ice: 4, water: 4, grass: 4, rock: 4 } as const;
  const w = stage({ ...NO_MODS, sets });
  wait(w, 400, ROLL);
  expect([w.h[H.kills], w.h[H.dealt], w.h[H.taken]]).toEqual([0, 0, 0]);
});
