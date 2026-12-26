/** What each of the eight items does. */
import {
  areasOf,
  buttons,
  eventsOf,
  foeAt,
  hit,
  modsOf,
  stage,
  wait,
} from '../../../testing/rift-build';
import { SET_VALUES } from './boons';
import { shareOf } from './damage';
import { EV, YOU } from './events';
import { TILE, idiv } from './fixed';
import { loseHeroHp } from './health';
import { ITEM_CAP, ITEM_IDS, ITEM_VALUES, METRONOME_MOST } from './items';
import { NO_MODS } from './mods';
import type { BoonId, ItemId, RiftMove } from './types';
import { H, outcome, stepWorld, type World } from './world';

const holding = (item: ItemId, moves?: readonly Partial<RiftMove>[]): World =>
  stage(modsOf([], [item]), moves);
const damageOf = (w: World): number =>
  eventsOf(w).find(([code]) => code === EV.hit || code === EV.crit)![2];

it('there are eight, and four can be held', () => {
  expect([ITEM_IDS.length, ITEM_CAP]).toEqual([8, 4]);
});

describe('Life Orb', () => {
  it('deals more with every attack', () => {
    const hitWith = (w: World): number => {
      hit(w, foeAt(w, 2, 0), 0);
      return damageOf(w);
    };
    const pct = 100 + ITEM_VALUES['life-orb'];
    expect(hitWith(holding('life-orb'))).toBe(shareOf(hitWith(stage(NO_MODS)), pct * 10));
  });

  it('takes 1 HP for attack 4 and for no other, but never the last one', () => {
    const w = holding('life-orb', [
      { cooldown: 0 },
      { cooldown: 0 },
      { cooldown: 0 },
      { cooldown: 0 },
    ]);
    for (const attack of [1, 2, 4]) stepWorld(w, buttons(attack));
    expect(w.h[H.hp]).toBe(160);
    stepWorld(w, buttons(8));
    expect(eventsOf(w, EV.loss)).toEqual([[EV.loss, YOU, 1]]);
    expect(w.h[H.hp]).toBe(159);
    w.h[H.hp] = 1;
    wait(w, 5, buttons(8));
    expect([w.h[H.hp], outcome(w)]).toEqual([1, 'running']);
  });
});

it('Leftovers heal a part of the maximum HP every 10 seconds', () => {
  const w = holding('leftovers');
  w.h[H.hp] = 50;
  wait(w, 599);
  expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([50, 0]);
  stepWorld(w, 0);
  // 1.6 HP; what is left counts the next time.
  expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([51, 60]);
  wait(w, 600);
  expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([53, 20]);
});

it('the Scope Lens makes critical hits as often as it says', () => {
  const crits = (w: World): number => {
    const i = foeAt(w, 2, 0);
    let count = 0;
    for (let n = 0; n < 6000; n++) {
      w.foe.hp[i] = 9600;
      w.evN = 0;
      hit(w, i, 0);
      count += eventsOf(w, EV.crit).length;
    }
    return count / 6000;
  };
  const usual = 1 / 24;
  expect(crits(stage(NO_MODS))).toBeCloseTo(usual, 1.7);
  expect(crits(holding('scope-lens'))).toBeCloseTo((usual * ITEM_VALUES['scope-lens']) / 100, 1.5);
});

describe('Focus Sash', () => {
  it('keeps you up once per room and says so', () => {
    const w = holding('focus-sash');
    w.h[H.burnT] = 100;
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    expect([outcome(w), w.h[H.hp], w.h[H.beltUsed], w.h[H.burnT]]).toEqual(['running', 1, 1, 0]);
    expect(eventsOf(w, EV.sash)).toEqual([[EV.sash, YOU, 1]]);
    expect(w.h[H.invulnT]).toBeGreaterThan(30);
    loseHeroHp(w, 9999);
    stepWorld(w, 0);
    expect(outcome(w)).toBe('down');
  });

  it('comes before the four Grass boons, which are left for the next time', () => {
    const grass: BoonId[] = ['grass-first', 'grass-others', 'grass-dodge', 'grass-passive'];
    const w = stage(modsOf(grass, ['focus-sash']));
    const seen: number[][] = [];
    for (let n = 0; n < 3; n++) {
      loseHeroHp(w, 9999);
      stepWorld(w, 0);
      seen.push([w.h[H.hp]!, w.h[H.beltUsed]!, w.h[H.revived]!]);
    }
    const part = idiv(w.h[H.maxHp]! * SET_VALUES.grass4, 100);
    expect(seen).toEqual([
      [1, 1, 0],
      [part, 1, 1],
      [0, 1, 1],
    ]);
    expect(outcome(w)).toBe('down');
  });
});

it('the Quick Claw shortens cooldowns', () => {
  const w = holding('quick-claw', [{ cooldown: 200 }]);
  stepWorld(w, buttons(1));
  expect(w.h[H.cd0]).toBe(200 - 2 * ITEM_VALUES['quick-claw']);
});

it('the Wide Lens makes all attacks larger, and adds up with the Water boon', () => {
  const radii = (w: World) => {
    foeAt(w, 2, 0);
    stepWorld(w, buttons(1));
    stepWorld(w, buttons(2));
    return [0, 1].map((slot) => w.area.a[areasOf(w, slot)[0]!]);
  };
  const cone = 2.5 * TILE;
  const more = (pct: number) => idiv(cone * (100 + pct), 100);
  expect(radii(holding('wide-lens'))).toEqual([more(20), more(20)]);
  expect(radii(stage(modsOf(['water-others'], ['wide-lens'])))).toEqual([more(20), more(45)]);
});

describe('Shell Bell', () => {
  const healed = (w: World) => (w.h[H.hp]! - 50) * 100 + w.h[H.healFrac]!;
  /** Hundredths of a HP for so much damage. */
  const rung = (damage: number) => idiv(damage * 100, ITEM_VALUES['shell-bell']);

  it('heals a part of the damage, boons included', () => {
    const w = holding('shell-bell');
    const i = foeAt(w, 2, 0);
    w.h[H.hp] = 50;
    const lost = hit(w, i, 0);
    expect(lost).toBeGreaterThan(20);
    expect(healed(w)).toBe(rung(lost));
    // Attacks of boons count, because that is the simpler rule.
    const more = hit(w, i, 4);
    expect(healed(w)).toBe(rung(lost) + rung(more));
  });

  it('rings for everybody a hit jumps to', () => {
    const w = stage(modsOf(['electric-first', 'electric-others'], ['shell-bell']), [
      { type: 'electric' },
    ]);
    const foes = [0, 1, 2, 3].map((n) => foeAt(w, 2, n * 0.5));
    w.h[H.hp] = 50;
    const lost = hit(w, foes[0]!, 0);
    const all = w.h[H.dealt]!;
    expect(eventsOf(w, EV.jump)).toHaveLength(3);
    expect(all).toBeGreaterThan(3 * lost);
    expect(healed(w)).toBe(rung(all));
  });

  it('but what an attack drains by itself comes from the foe that was hit', () => {
    const healedBy = (jumps: boolean): number => {
      const w = stage(modsOf(jumps ? ['electric-first'] : []), [{ drain: 10 }]);
      const [i] = [foeAt(w, 2, 0), foeAt(w, 2, 0.5)];
      w.h[H.hp] = 50;
      hit(w, i, 0);
      return healed(w);
    };
    expect(healedBy(true)).toBe(healedBy(false));
  });

  it('shares the limit of 3 % per hit with every other healing', () => {
    const w = holding('shell-bell', [{ drain: 75, power: 250 }]);
    w.h[H.hp] = 50;
    hit(w, foeAt(w, 2, 0), 0);
    expect(healed(w)).toBe(160 * 3);
    const crowd = stage(modsOf(['electric-first', 'electric-others'], ['shell-bell']), [
      { type: 'electric', power: 9000 },
    ]);
    for (let n = 0; n < 4; n++) foeAt(crowd, 2, n * 0.5);
    crowd.h[H.hp] = 50;
    hit(crowd, 0, 0);
    expect(rung(crowd.h[H.dealt]!)).toBeGreaterThan(160 * 3);
    expect(healed(crowd)).toBe(160 * 3);
  });
});

describe('Metronome', () => {
  const always = [0, 1, 2, 3].map(() => ({ cooldown: 0 }));

  it('counts the same attack in a row, up to five times', () => {
    const w = holding('metronome', always);
    const counts: number[] = [];
    for (const attack of [1, 1, 1, 1, 1, 1, 1, 2, 2, 1]) {
      stepWorld(w, buttons(attack));
      stepWorld(w, 0);
      counts.push(w.h[H.sameCount]!);
    }
    expect(counts).toEqual([0, 1, 2, 3, 4, METRONOME_MOST, METRONOME_MOST, 0, 1, 0]);
  });

  it('gives its bonus to that attack only', () => {
    const damage = (same: number, slot: number): number => {
      const w = holding('metronome');
      w.h[H.lastSlot] = 1;
      w.h[H.sameCount] = same;
      hit(w, foeAt(w, 2, 0), slot);
      return damageOf(w);
    };
    const pct = 100 + 3 * ITEM_VALUES.metronome;
    expect(damage(3, 0)).toBe(shareOf(damage(0, 0), pct * 10));
    expect(damage(3, 1)).toBe(damage(0, 1));
  });
});

it('items leave no trace in a world without them', () => {
  const w = stage(NO_MODS);
  foeAt(w, 2, 0);
  wait(w, 400, buttons(15, true));
  const { castCount, lastSlot, sameCount, nextHit, beltUsed, revived, boltT, dodgeGiftT } = H;
  const columns = [castCount, lastSlot, sameCount, nextHit, beltUsed, revived, boltT, dodgeGiftT];
  for (const column of columns) expect(w.h[column]).toBe(0);
});
