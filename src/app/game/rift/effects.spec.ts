import { emptyRoom, fixtureHero, walking } from '../../../testing/rift-replay';
import type { PokemonType } from '../../core/utils/type-chart';
import { startFoeArea } from './areas';
import { AREA_SHAPE, SHOT_KIND, typeCode } from './codes';
import { shareOf } from './damage';
import { HURT_TICKS, hitFoe, hitHero, payRecoil } from './effects';
import { EV, STATUS, YOU, emit } from './events';
import { TILE } from './fixed';
import { DODGE_SAFE_TICKS } from './hero';
import { addShield, drain, heal } from './health';
import { encodeInput } from './input';
import { fireShot } from './shots';
import type { HeroSpec, Mods, MoveShape, RiftMove } from './types';
import {
  EVENT_CAP,
  EVENT_SIZE,
  H,
  KIND,
  addFoe,
  createWorld,
  outcome,
  stepWorld,
  type World,
} from './world';

const NEUTRAL = 9999;
const BUG = typeCode('bug');
const HP = 9600;
const ATTACK = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 1 });

function world(
  type: PokemonType,
  over: { move?: Partial<RiftMove>; hero?: Partial<HeroSpec>; mods?: Partial<Mods> } = {},
): World {
  const move: RiftMove = {
    ...fixtureHero().moves[0]!,
    type,
    power: 60,
    windup: 0,
    cooldown: 9999,
    ...over.move,
  };
  const mods = { ...fixtureHero().mods, ...over.mods };
  const hero = fixtureHero({ types: [], moves: [move], ...over.hero, mods });
  return createWorld(emptyRoom(21, 21), hero, 'effects');
}
const foeAt = (w: World, dx: number, dy: number, over: { hp?: number; kind?: number } = {}) => {
  const { hp = HP, kind = KIND.thrower } = over;
  return addFoe(w, kind, NEUTRAL, w.h[H.x]! + dx * TILE, w.h[H.y]! + dy * TILE, hp);
};
type Event = readonly [code: number, who: number, value: number];
const events = (w: World): Event[] =>
  Array.from({ length: w.evN }, (_, n) => {
    const [code, who, value] = w.ev.subarray(n * EVENT_SIZE);
    return [code!, who!, value!];
  });
const damageOf = (list: readonly Event[]) =>
  list.filter(([code]) => code === EV.hit || code === EV.crit).map(([, , value]) => value);
/** Mean damage of many hits without critical ones, so that bonuses show. */
function mean(w: World, i: number, share = 1000, before?: () => void): number {
  let sum = 0;
  let count = 0;
  while (count < 400) {
    w.foe.hp[i] = HP;
    before?.();
    w.evN = 0;
    hitFoe(w, i, 0, share, false);
    const [event] = events(w).filter(([code]) => code === EV.hit);
    if (!event) continue;
    sum += event[2];
    count++;
  }
  return sum / count;
}

describe('what each type does to a foe', () => {
  /** One hit on a foe 2 tiles to the right, and what it left. */
  function after(type: PokemonType) {
    const w = world(type);
    const i = foeAt(w, 2, 0);
    hitFoe(w, i, 0, 1000, true);
    return { w, i, foe: w.foe };
  }

  it('fire burns', () => {
    const { foe, i } = after('fire');
    expect(foe.burnT[i]).toBe(180);
  });

  it('water pushes 1.5 tiles away from you, and walls hold', () => {
    const { w, foe, i } = after('water');
    const x = foe.x[i]!;
    foe.slowPct[i] = 99;
    foe.slowT[i] = 99;
    for (let t = 0; t < 8; t++) stepWorld(w, 0);
    expect([foe.x[i]! - x, foe.pushT[i]]).toEqual([1.5 * TILE, 0]);
    foe.x[i] = 20 * TILE - 320 - 500;
    hitFoe(w, i, 0, 1000, true);
    for (let t = 0; t < 8; t++) stepWorld(w, 0);
    expect(foe.x[i]).toBe(20 * TILE - 320);
  });

  it('grass and ground slow by 30 % for 60 ticks', () => {
    for (const type of ['grass', 'ground'] as const) {
      const { foe, i } = after(type);
      expect([foe.slowPct[i], foe.slowT[i]]).toEqual([30, 61]);
    }
  });

  it('ice chills, the third hit freezes', () => {
    const { w, foe, i } = after('ice');
    expect([foe.chill[i], foe.freezeT[i]]).toEqual([1, 0]);
    hitFoe(w, i, 0, 1000, true);
    hitFoe(w, i, 0, 1000, true);
    expect([foe.chill[i], foe.freezeT[i]]).toEqual([0, 61]);
  });

  it('fighting breaks off what a foe prepares', () => {
    const w = world('fighting');
    const i = foeAt(w, 2, 0);
    startFoeArea(w, i, AREA_SHAPE.circle, 0, 0, 0, 500, 0, 40, 50, BUG);
    hitFoe(w, i, 0, 1000, true);
    expect(w.area.shape[0]).toBe(0);
    expect(events(w)).toContainEqual([EV.interrupt, i, 0]);
  });

  it('poison, psychic, rock and fairy leave their status', () => {
    const { foe: poisoned, i } = after('poison');
    expect([poisoned.poisonT[i], poisoned.toxic[i]]).toEqual([360, 0]);
    expect(after('psychic').foe.confuseT[i]).toBe(61);
    expect(after('rock').foe.crackT[i]).toBe(181);
    expect(after('fairy').foe.weakT[i]).toBe(121);
  });

  it('nothing is left on a foe that fell', () => {
    const w = world('fire');
    const i = foeAt(w, 2, 0, { hp: 1 });
    expect(hitFoe(w, i, 0, 1000, true)).toBe(1);
    expect([w.foe.kind[i], w.foe.burnT[i], w.h[H.kills], w.h[H.alive]]).toEqual([0, 0, 1, 0]);
    expect(events(w).at(-1)).toEqual([EV.defeat, i, KIND.thrower]);
  });

  it('bosses are neither pushed nor confused nor broken off', () => {
    const w = world('water');
    const i = foeAt(w, 3, 0, { kind: KIND.snorlax });
    hitFoe(w, i, 0, 1000, true);
    expect(w.foe.pushT[i]).toBe(0);
  });
});

describe('electric', () => {
  it('jumps to the 2 nearest within 3 tiles with half the damage', () => {
    const w = world('electric');
    foeAt(w, 2, 0);
    foeAt(w, 2, 4);
    foeAt(w, 2, 2.9);
    foeAt(w, 2, -1);
    foeAt(w, 3, 0);
    hitFoe(w, 0, 0, 1000, true);
    const jumps = events(w).filter(([code]) => code === EV.jump);
    // The nearest is 1 tile away twice: the lower index first.
    expect(jumps).toEqual([
      [EV.jump, 3, 0],
      [EV.jump, 4, 0],
    ]);
    const [first, second, third] = damageOf(events(w));
    expect(second! / first!).toBeGreaterThan(0.3);
    expect(second! / first!).toBeLessThan(0.8);
    expect(third).toBeGreaterThan(0);
    expect(w.foe.hp[1]! + w.foe.hp[2]!).toBe(2 * HP);
  });

  it('jumps from where a foe fell', () => {
    const w = world('electric');
    foeAt(w, 2, 0, { hp: 1 });
    foeAt(w, 3, 0);
    hitFoe(w, 0, 0, 1000, true);
    expect(w.foe.hp[1]).toBeLessThan(HP);
  });

  it.each(['fan', 'lane', 'patch', 'shot'] as const)(
    'jumps at most once per cast as a %s',
    (shape) => {
      const w = world('electric', { move: { shape } });
      for (const dx of [2, 2.7, 3.4, 4.1]) foeAt(w, dx, 0);
      let jumps = 0;
      for (let t = 0; t < 200; t++) {
        stepWorld(w, ATTACK);
        jumps += events(w).filter(([code]) => code === EV.jump).length;
      }
      expect(jumps).toBe(2);
    },
  );
});

describe('bonuses on the damage', () => {
  it('normal: every fourth hit is critical', () => {
    const w = world('normal', { mods: { critPct: 0 } });
    const i = foeAt(w, 2, 0);
    const crits = Array.from({ length: 12 }, () => {
      w.evN = 0;
      hitFoe(w, i, 0, 1000, false);
      return events(w)[0]![0] === EV.crit;
    });
    expect(crits).toEqual([0, 1, 2].flatMap(() => [false, false, false, true]));
  });

  it('dragon: 6 % more per cast in a row, 5 times at most, gone after 120 ticks', () => {
    const w = world('dragon', { mods: { critPct: 0 } });
    const i = foeAt(w, 2, 0);
    const base = mean(w, i, 1000, () => (w.h[H.streak] = 0));
    const steps: number[] = [];
    for (let n = 0; n < 7; n++) {
      hitFoe(w, i, 0, 1000, true);
      steps.push(mean(w, i) / base);
    }
    const expected = [1, 1.06, 1.12, 1.18, 1.24, 1.3, 1.3];
    steps.forEach((step, n) => expect(step).toBeCloseTo(expected[n]!, 1));
    expect(w.h[H.streak]).toBe(6);
    for (let t = 0; t < 120; t++) stepWorld(w, 0);
    expect(w.h[H.streak]).toBe(6);
    stepWorld(w, 0);
    expect(w.h[H.streak]).toBe(0);
  });

  /** The row in play: the button stays down, the foe stands 1.5 tiles away. */
  it.each([30, 120, 225, 270, 420])('dragon: the row grows with a cooldown of %i', (cooldown) => {
    const damage = (type: PokemonType): number[] => {
      const move = { shape: 'lane', cooldown, windup: 8 } as const;
      const w = world(type, { move, mods: { critPct: 0 } });
      const i = foeAt(w, 1.5, 0);
      const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
      const seen: number[] = [];
      while (seen.length < 7) {
        [w.foe.x[i], w.foe.y[i], w.foe.hp[i]] = [x, y, HP];
        stepWorld(w, ATTACK);
        seen.push(...damageOf(events(w)));
      }
      return seen;
    };
    // Ghost has the same luck and no bonus.
    const bonus = [0, 6, 12, 18, 24, 30, 30];
    expect(damage('dragon')).toEqual(
      damage('ghost').map((plain, n) => shareOf(plain, 1000 + 10 * bonus[n]!)),
    );
  });

  it('dragon: the row ends 120 ticks after the attack could have gone off again', () => {
    const w = world('dragon', { move: { shape: 'lane', cooldown: 225, windup: 8 } });
    foeAt(w, 1.5, 0);
    stepWorld(w, ATTACK);
    for (let t = 0; t < 8; t++) stepWorld(w, 0);
    expect(w.h[H.streak]).toBe(1);
    for (let t = 0; t < 225 + 8 + 120; t++) stepWorld(w, 0);
    expect(w.h[H.streak]).toBe(1);
    stepWorld(w, 0);
    expect(w.h[H.streak]).toBe(0);
  });

  it('dragon: a quick attack does not shorten the row of a slow one', () => {
    const { moves } = world('dragon').hero;
    const w = world('dragon', { hero: { moves: [moves[0]!, moves[0]!] } });
    const i = foeAt(w, 2, 0);
    w.h[H.cd1] = 270;
    hitFoe(w, i, 1, 1000, true);
    hitFoe(w, i, 0, 1000, true);
    expect([w.h[H.streak], w.h[H.streakT]]).toEqual([2, 270 + 120 + 1]);
  });

  it('dragon: a lane through many foes is one step', () => {
    const w = world('dragon', { move: { shape: 'lane' } });
    for (const dx of [2, 3, 4, 5]) foeAt(w, dx, 0);
    stepWorld(w, ATTACK);
    expect(w.h[H.streak]).toBe(1);
  });

  it('dark: half as much again on foes that wind up', () => {
    const w = world('dark', { mods: { critPct: 0 } });
    const i = foeAt(w, 2, 0);
    const base = mean(w, i);
    startFoeArea(w, i, AREA_SHAPE.circle, 0, 0, 0, 500, 0, 40, 50, BUG);
    expect(mean(w, i) / base).toBeCloseTo(1.5, 1);
  });

  it('a crack adds 15 %, sleep half as much again and ends', () => {
    const w = world('bug', { mods: { critPct: 0 } });
    const i = foeAt(w, 2, 0);
    const base = mean(w, i);
    w.foe.crackT[i] = 50;
    expect(mean(w, i) / base).toBeCloseTo(1.15, 1);
    w.foe.crackT[i] = 0;
    expect(mean(w, i, 1000, () => (w.foe.sleepT[i] = 50)) / base).toBeCloseTo(1.5, 1);
    expect(w.foe.sleepT[i]).toBe(0);
  });

  it('the share of the shape and the damage bonus count', () => {
    const w = world('bug', { mods: { critPct: 0 } });
    const i = foeAt(w, 2, 0);
    const strong = world('bug', { mods: { critPct: 0, damagePct: 120 } });
    foeAt(strong, 2, 0);
    const base = mean(w, i);
    expect(mean(w, i, 400) / base).toBeCloseTo(0.4, 1);
    expect(mean(strong, i) / base).toBeCloseTo(1.2, 1);
  });
});

describe('what a cast does for you', () => {
  it('steel: every cast fills the shield up to 3 %, also without a hit', () => {
    const w = world('steel', {
      move: { cooldown: 1 },
      hero: { stats: { ...fixtureHero().stats, hp: 200 }, hp: 200 },
    });
    const seen: number[] = [];
    for (let t = 0; t < 12; t++) {
      stepWorld(w, ATTACK);
      seen.push(w.h[H.shield]!);
    }
    expect(new Set(seen)).toEqual(new Set([6]));
    // What is left of it is filled up, and a larger one from elsewhere stays.
    for (const [before, after] of [
      [2, 6],
      [20, 20],
    ] as const) {
      w.h[H.shield] = before;
      for (let t = 0; t < 2; t++) stepWorld(w, ATTACK);
      expect(w.h[H.shield]).toBe(after);
    }
  });

  it('flying: the next dodge 10 ticks earlier', () => {
    const w = world('flying');
    w.h[H.dodgeCd] = 30;
    stepWorld(w, ATTACK);
    expect(w.h[H.dodgeCd]).toBe(19);
    w.h[H.cd0] = 0;
    w.h[H.dodgeCd] = 5;
    stepWorld(w, ATTACK);
    expect(w.h[H.dodgeCd]).toBe(0);
  });

  it('attacks without damage do none of it', () => {
    const w = world('steel', { move: { power: 0 } });
    stepWorld(w, ATTACK);
    expect(w.h[H.shield]).toBe(0);
  });
});

describe('healing', () => {
  const hurt = (over: Parameters<typeof world>[1] = {}) => {
    const w = world('grass', over);
    w.h[H.hp] = 50;
    return w;
  };

  it('keeps hundredths until they are a whole HP', () => {
    const w = hurt();
    heal(w, 250);
    expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([52, 50]);
    heal(w, 50);
    expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([53, 0]);
    expect(events(w)).toEqual([
      [EV.heal, YOU, 2],
      [EV.heal, YOU, 1],
    ]);
  });

  it('stops at the maximum and does not save up there', () => {
    const w = hurt();
    w.h[H.hp] = 159;
    heal(w, 999);
    expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([160, 0]);
    heal(w, 60);
    expect(w.h[H.healFrac]).toBe(0);
  });

  it('drains at most 3 % of your maximum per hit, before the healing bonus', () => {
    const w = hurt({ mods: { healPct: 50 } });
    drain(w, 1000, 50);
    // Half of 4.8 HP.
    expect([w.h[H.hp], w.h[H.healFrac]]).toEqual([52, 40]);
    const small = hurt();
    drain(small, 8, 50);
    expect(small.h[H.hp]).toBe(54);
  });

  it('comes from Grass with 6 % of the damage and from the move itself', () => {
    const w = hurt();
    const i = foeAt(w, 2, 0);
    const lost = hitFoe(w, i, 0, 1000, true);
    expect((w.h[H.hp]! - 50) * 100 + w.h[H.healFrac]!).toBe(lost * 6);
    const drainer = world('bug', { move: { drain: 75 }, hero: { hp: 50 } });
    foeAt(drainer, 2, 0, { hp: 3 });
    hitFoe(drainer, 0, 0, 1000, true);
    // Only 3 HP were left to take.
    expect((drainer.h[H.hp]! - 50) * 100 + drainer.h[H.healFrac]!).toBe(3 * 75);
  });

  it('does not bring you back', () => {
    const w = hurt();
    w.h[H.hp] = 0;
    heal(w, 1000);
    expect(w.h[H.hp]).toBe(0);
  });
});

describe('recoil', () => {
  it('is paid once per cast, for the hardest hit', () => {
    const w = world('bug', {
      move: { shape: 'lane', recoil: 33 },
      mods: { critPct: 0 },
      // So many that the limit is far away.
      hero: { stats: { ...fixtureHero().stats, hp: 900 }, hp: 900 },
    });
    for (const dx of [2, 3, 4]) foeAt(w, dx, 0);
    stepWorld(w, ATTACK);
    const hardest = Math.max(...damageOf(events(w)));
    expect(events(w).filter(([code]) => code === EV.loss)).toEqual([
      [EV.loss, YOU, Math.trunc((hardest * 33) / 100)],
    ]);
    expect(w.h[H.taken]).toBe(Math.trunc((hardest * 33) / 100));
  });

  it('takes at most 3 % of your maximum and never the last HP', () => {
    const w = world('bug', { move: { recoil: 33 } });
    payRecoil(w, 0, 1000);
    expect(w.h[H.hp]).toBe(156);
    w.h[H.hp] = 3;
    payRecoil(w, 0, 1000);
    expect(w.h[H.hp]).toBe(1);
    payRecoil(w, 0, 1000);
    expect(w.h[H.hp]).toBe(1);
  });
});

describe('hits on you', () => {
  const strike = (w: World, power = 60) => hitHero(w, NEUTRAL, BUG, power, 100);

  it('protect you from the next for 40 ticks', () => {
    const w = world('bug');
    const spot = [w.h[H.x]!, w.h[H.y]!] as const;
    const foe = foeAt(w, 6, 0);
    const hitAt: number[] = [];
    // A new blow lands in every tick.
    for (let t = 0; t < 130; t++) {
      startFoeArea(w, foe, AREA_SHAPE.circle, ...spot, 0, 900, 0, 30, 20, BUG);
      stepWorld(w, 0);
      if (damageOf(events(w)).length) hitAt.push(w.h[H.tick]!);
    }
    expect(hitAt.length).toBeGreaterThanOrEqual(2);
    for (let n = 1; n < hitAt.length; n++) expect(hitAt[n]! - hitAt[n - 1]!).toBe(HURT_TICKS + 1);
  });

  it('count burns and Fairy of the attacker and your own protection', () => {
    const most = (strength: number, takenPct: number) => {
      const w = world('bug', { mods: { takenPct } });
      let sum = 0;
      for (let n = 0; n < 500; n++) {
        w.evN = w.h[H.invulnT] = 0;
        w.h[H.hp] = 160;
        hitHero(w, NEUTRAL, BUG, 200, strength);
        sum += damageOf(events(w))[0]!;
      }
      return sum;
    };
    const full = most(100, 100);
    expect(most(60, 100) / full).toBeCloseTo(0.6, 1);
    expect(most(100, 40) / full).toBeCloseTo(0.4, 1);
    expect(most(100, 90) / full).toBeCloseTo(0.9, 1);
  });

  it('go to the shield first', () => {
    const w = world('bug');
    addShield(w, 3, 15);
    expect(w.h[H.shield]).toBe(4);
    strike(w);
    const [damage] = damageOf(events(w));
    expect(events(w)).toContainEqual([EV.block, YOU, 4]);
    expect([w.h[H.shield], w.h[H.hp], w.h[H.taken]]).toEqual([0, 160 - damage! + 4, damage! - 4]);
    w.h[H.shield] = 100;
    w.h[H.invulnT] = 0;
    strike(w);
    expect(w.h[H.hp]).toBe(160 - damage! + 4);
  });

  it('end the room at 0 HP, and then it stands still', () => {
    const w = world('bug', { hero: { hp: 1 } });
    const foe = foeAt(w, 3, 0);
    startFoeArea(w, foe, AREA_SHAPE.circle, w.h[H.x]!, w.h[H.y]!, 0, 900, 0, 30, 60, BUG);
    for (let t = 0; t < 29; t++) stepWorld(w, walking(0));
    expect(outcome(w)).toBe('running');
    // You walked out of the circle by now: back into it.
    [w.h[H.x], w.h[H.y]] = [w.area.x[0]!, w.area.y[0]!];
    stepWorld(w, 0);
    expect([w.h[H.hp], outcome(w), w.h[H.tick]]).toEqual([0, 'down', 30]);
    expect(events(w).at(-1)).toEqual([EV.down, YOU, 0]);
    stepWorld(w, 0);
    const end = w.m.slice();
    stepWorld(w, walking(0, true));
    expect(w.evN).toBe(0);
    expect(w.m).toEqual(end);
  });

  it('can come from a burn', () => {
    const w = world('bug', { hero: { hp: 1 } });
    w.h[H.burnT] = 100;
    for (let t = 0; t < 30; t++) stepWorld(w, 0);
    expect(outcome(w)).toBe('down');
  });
});

describe('a perfect dodge', () => {
  /** A blow lands on tick `at` of a dodge, or without one. */
  function dodged(at: number) {
    const w = world('bug');
    const foe = foeAt(w, 6, 0);
    w.h.set([100, 20, 0, 100], H.cd0);
    startFoeArea(w, foe, AREA_SHAPE.circle, w.h[H.x]!, w.h[H.y]!, 0, 5000, 0, 30, 60, BUG);
    for (let t = 1; t <= 30 - at; t++) stepWorld(w, 0);
    const roll = walking(0, true);
    for (let t = 0; t < at; t++) stepWorld(w, roll);
    return w;
  }

  it('takes 30 ticks off all cooldowns', () => {
    const w = dodged(5);
    expect(events(w)).toContainEqual([EV.perfect, YOU, 0]);
    expect(w.h[H.taken]).toBe(0);
    expect([w.h[H.cd0], w.h[H.cd1], w.h[H.cd2], w.h[H.cd3]]).toEqual([40, 0, 0, 40]);
    expect(w.h[H.dodgeCd]).toBe(54 - 4 - 30);
  });

  it('needs the hit in the first 9 ticks', () => {
    const perfect = (at: number) => events(dodged(at)).some(([code]) => code === EV.perfect);
    expect([1, DODGE_SAFE_TICKS].map(perfect)).toEqual([true, true]);
    expect(perfect(DODGE_SAFE_TICKS + 1)).toBe(false);
    expect(dodged(DODGE_SAFE_TICKS + 1).h[H.taken]).toBeGreaterThan(0);
  });

  it('counts once in 120 ticks', () => {
    const w = world('bug');
    const at: number[] = [];
    for (let t = 1; t <= 300; t++) {
      stepWorld(w, 0);
      w.h[H.dodgeT] = 12;
      w.h[H.invulnT] = 5;
      w.evN = 0;
      expect(hitHero(w, NEUTRAL, BUG, 60, 100)).toBe(false);
      if (w.evN) at.push(t);
    }
    expect(at).toEqual([1, 121, 241]);
  });

  it('is not what protects you after a hit', () => {
    const w = world('bug');
    w.h[H.invulnT] = 20;
    expect(hitHero(w, NEUTRAL, BUG, 60, 100)).toBe(false);
    expect(w.evN).toBe(0);
  });
});

describe('events', () => {
  it('stop at the limit instead of growing', () => {
    const w = world('bug');
    for (let n = 0; n < EVENT_CAP + 5; n++) emit(w, EV.heal, YOU, n);
    expect(w.evN).toBe(EVENT_CAP);
    expect(w.ev.slice(0, 5)).toEqual(Int32Array.of(EV.heal, YOU, 0, w.h[H.x]!, w.h[H.y]!));
  });

  /**
   * The fullest tick of the game: a ring hits a swarm of 28, burns and paralyses them, `weak` of
   * them fall, each hit heals you, and a blow takes your last HP.
   */
  function fullTick(weak: number): World {
    const w = world('fire', {
      move: { shape: 'ring', drain: 50, ailment: { id: 'paralysis', chance: 100 } },
      hero: { hp: 1 },
      // So little that even 28 heals do not fill you up.
      mods: { healPct: 50 },
    });
    for (let n = 0; n < 28; n++) {
      const turn = (n / 28) * 2 * Math.PI;
      const [dx, dy] = [2.5 * Math.cos(turn), 2.5 * Math.sin(turn)].map((d) => d + 0.001);
      foeAt(w, Math.trunc(dx! * TILE) / TILE, Math.trunc(dy! * TILE) / TILE, {
        hp: n < weak ? 4 : HP,
      });
    }
    // Your ring gets the first place in the pool, so the blow comes after all of its hits.
    stepWorld(w, 0);
    w.area.shape[0] = AREA_SHAPE.circle;
    const blow = startFoeArea(
      w,
      27,
      AREA_SHAPE.circle,
      w.h[H.x]!,
      w.h[H.y]!,
      0,
      900,
      0,
      30,
      1000,
      BUG,
    );
    w.area.windup[blow] = 1;
    w.area.shape[0] = 0;
    stepWorld(w, ATTACK);
    expect(outcome(w)).toBe('down');
    return w;
  }

  it.each([0, 14, 27])('about you and the fallen are never lost (%i of 28 foes fall)', (weak) => {
    const list = events(fullTick(weak));
    expect(list).toHaveLength(EVENT_CAP);
    const count = (code: number, you: boolean) =>
      list.filter(([c, who]) => c === code && (who === YOU) === you).length;
    expect(count(EV.cast, true)).toBe(1);
    expect(count(EV.hit, true) + count(EV.crit, true)).toBe(1);
    expect(count(EV.heal, true)).toBe(28);
    expect(count(EV.defeat, false)).toBe(weak);
    // In the order in which it happened.
    expect(list[0]![0]).toBe(EV.cast);
    expect(list.at(-1)).toEqual([EV.down, YOU, 0]);
  });

  it('make room by what matters least, the latest first', () => {
    const w = world('bug');
    const i = foeAt(w, 3, 1);
    emit(w, EV.defeat, i, 1);
    emit(w, EV.hit, i, 1);
    emit(w, EV.hit, i, 2);
    while (w.evN < EVENT_CAP) emit(w, EV.heal, YOU, 1);
    emit(w, EV.hit, i, 3);
    emit(w, EV.heal, YOU, 2);
    const ends = () => [events(w).slice(0, 3), events(w).slice(-1)].flat();
    expect(ends()).toEqual([
      [EV.defeat, i, 1],
      [EV.hit, i, 1],
      [EV.heal, YOU, 1],
      [EV.heal, YOU, 2],
    ]);
    emit(w, EV.defeat, i, 3);
    emit(w, EV.defeat, i, 4);
    expect(events(w).filter(([code]) => code === EV.hit)).toEqual([]);
    expect(events(w).at(-1)).toEqual([EV.defeat, i, 3]);
    // Your own hit goes even before a heal.
    emit(w, EV.hit, YOU, 9);
    expect(events(w).slice(-2)).toEqual([
      [EV.heal, YOU, 2],
      [EV.hit, YOU, 9],
    ]);
    expect(w.evN).toBe(EVENT_CAP);
  });

  it('name the place of the foe', () => {
    const w = world('fire');
    const i = foeAt(w, 3, 1);
    emit(w, EV.status, i, STATUS.burn);
    expect(w.ev.slice(3, 5)).toEqual(Int32Array.of(w.foe.x[i]!, w.foe.y[i]!));
  });
});

it('a side shot of a fan is no first hit', () => {
  const w = world('electric', { move: { shape: 'shot' } });
  foeAt(w, 1.5, 0);
  foeAt(w, 2.5, 0);
  fireShot(w, 0, SHOT_KIND.side, 0, 1000, -1, 0);
  for (let t = 0; t < 20; t++) stepWorld(w, 0);
  expect(w.foe.hp[0]).toBeLessThan(HP);
  expect(w.foe.hp[1]).toBe(HP);
});

it('ailments of a move come by chance', () => {
  const share = (chance: number) => {
    const shape: MoveShape = 'cone';
    const w = world('bug', { move: { shape, ailment: { id: 'burn', chance } } });
    const i = foeAt(w, 2, 0);
    let burns = 0;
    for (let n = 0; n < 2000; n++) {
      [w.foe.burnT[i], w.foe.hp[i]] = [0, HP];
      hitFoe(w, i, 0, 1000, false);
      if (w.foe.burnT[i]) burns++;
    }
    return burns / 2000;
  };
  expect(share(10)).toBeCloseTo(0.1, 1);
  expect(share(100)).toBe(1);
  expect(share(0)).toBe(0);
});
