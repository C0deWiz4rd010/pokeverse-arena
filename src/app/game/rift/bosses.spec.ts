import { emptyRoom, fixtureHero, randomLog } from '../../../testing/rift-replay';
import { bossFits } from './boss-landing';
import { PATTERNS, isLeap, layPattern } from './boss-patterns';
import { SET_VALUES } from './boons';
import { ARRIVAL, LEAP, LOOK, OPENING, PATIENCE, bossOf } from './bosses';
import { AREA_SHAPE, FOE_STATE, OWNER, RIFT_SHAPE, typeCode } from './codes';
import { BOSSES, type BossPatternId } from './data/kits';
import { EV, STATUS, YOU } from './events';
import { TILE } from './fixed';
import { loseFoeHp } from './health';
import { encodeInput } from './input';
import { roomSpec } from './rooms';
import { fireFoeShot } from './shots';
import { slowFoe, stunFoe } from './status';
import type { RiskLevel, RoomSpec } from './types';
import {
  AREA_CAP,
  EVENT_SIZE,
  H,
  KIND,
  addFoe,
  cloneWorld,
  createWorld,
  hashWorld,
  outcome,
  stepWorld,
  type World,
} from './world';

type Zone = RoomSpec['zone'];

/** You cannot fall, unless a test wants you to. */
const TOUGH = fixtureHero({ hp: 9000, mods: { ...fixtureHero().mods, hpPct: 5600 } });

function start(zone: Zone, risk: RiskLevel = 0, warnPct = 100, hero = TOUGH): World {
  const room = roomSpec({ room: zone * 5 + 4, kind: 'boss', risk, warnPct }, 'bosses');
  return createWorld(room, hero, 'bosses');
}

/** After each tick; `true` ends it. */
type Look = (w: World) => boolean | void;

function play(w: World, ticks: number, look?: Look, input = 0): void {
  for (let t = 0; t < ticks; t++) {
    w.h[H.hp] = w.h[H.maxHp]!;
    stepWorld(w, input);
    if (look?.(w) === true) return;
  }
}

function until(w: World, isSo: (w: World) => boolean, most = 3000): void {
  let found = false;
  play(w, most, (now) => (found = isSo(now)));
  if (!found) throw new Error('It never came to that.');
}

const told = (w: World, code: number) =>
  Array.from({ length: w.evN }, (_, n) => [...w.ev.subarray(n * EVENT_SIZE, (n + 1) * EVENT_SIZE)])
    .filter(([one]) => one === code)
    .map(([, who, value]) => [who, value]);

/** Places of the areas of the boss that still warn. */
const warnings = ({ area }: World) =>
  [...area.shape.keys()].filter(
    (n) =>
      area.shape[n] !== 0 &&
      area.shape[n] !== RIFT_SHAPE &&
      area.owner[n] === OWNER.foe &&
      area.windup[n]! > 0,
  );

const isHere = (w: World) => bossOf(w) >= 0 && w.foe.phase[bossOf(w)]! > 0;

/** The boss has come. You may stand somewhere else then. */
function arrived(zone: Zone, risk: RiskLevel = 0, warnPct = 100): { w: World; i: number } {
  const w = start(zone, risk, warnPct);
  until(w, isHere);
  return { w, i: bossOf(w) };
}

function putYou({ h }: World, x: number, y: number): void {
  h[H.x] = x;
  h[H.y] = y;
}

/** You are always so far below or above it: near enough for every pattern. */
function stayNear(w: World, i: number, away = 2000): void {
  const [x, y] = [w.foe.x[i]!, w.foe.y[i]!];
  const side = y > (w.room.h * TILE) / 2 ? -1 : 1;
  putYou(w, x, y + side * away);
}

/** In the middle of the room, and ready for the pattern at `step`. */
function ready(zone: Zone, phase: 1 | 2, step: number, warnPct = 100): { w: World; i: number } {
  const { w, i } = arrived(zone, 0, warnPct);
  const { foe, room } = w;
  foe.x[i] = (room.w * TILE) / 2;
  foe.y[i] = (room.h * TILE) / 2;
  foe.phase[i] = phase;
  foe.step[i] = step;
  foe.cd[i] = 0;
  foe.t[i] = PATIENCE;
  stayNear(w, i);
  return { w, i };
}

const patternName = (id: number) =>
  Object.entries(PATTERNS).find(([, pattern]) => pattern.id === id)?.[0];

describe('the arrival', () => {
  /** A boss room has no waves, and set 4 needs a shield that can break. */
  it.each([
    ['gives the shield of two Rock boons once', { rock: 2 }, SET_VALUES.rock2],
    ['gives no shield without them', {}, 0],
  ] as const)('%s', (_, sets, pct) => {
    const w = start(1, 0, 100, { ...TOUGH, mods: { ...TOUGH.mods, sets } });
    play(w, ARRIVAL - 1);
    expect(w.h[H.shield]).toBe(0);
    until(w, isHere);
    const shield = Math.trunc((w.h[H.maxHp]! * pct) / 100);
    expect(w.h[H.shield]).toBe(shield);
    play(w, LOOK - 1);
    expect(w.h[H.shield]).toBe(shield);
  });

  it.each([0, 1, 2] as const)('comes out of a rift opposite to you (zone index %i)', (zone) => {
    const w = start(zone);
    const { room, area } = w;
    play(w, 1);
    expect([area.shape[0], area.windup[0], w.h[H.wave]]).toEqual([RIFT_SHAPE, ARRIVAL, 1]);
    const [x, y] = [area.x[0]!, area.y[0]!];
    expect([x + w.h[H.x]!, y + w.h[H.y]!]).toEqual([room.w * TILE, room.h * TILE]);

    play(w, ARRIVAL - 1);
    expect(bossOf(w)).toBe(-1);
    play(w, 1);
    const i = bossOf(w);
    const { species, slug, hp } = BOSSES[zone]!;
    expect([w.foe.kind[i], w.foe.species[i], w.foe.hp[i]]).toEqual([KIND[slug], species, hp]);
    expect([w.foe.x[i], w.foe.y[i], w.foe.phase[i]]).toEqual([x, y, 1]);
    expect(told(w, EV.phase)).toEqual([[i, 1]]);
    expect(w.h[H.waveT]).toBe(ARRIVAL);
  });

  it('gives you a look at it first', () => {
    const { w, i } = arrived(0);
    let ticks = 0;
    until(w, () => ++ticks > 0 && w.foe.state[i] === FOE_STATE.warning);
    expect(ticks).toBe(LOOK);
  });

  it('waits for a free place in the pool of areas', () => {
    const w = start(0);
    w.area.shape.fill(AREA_SHAPE.circle);
    w.area.active.fill(9);
    w.area.owner.fill(OWNER.hero);
    play(w, 3);
    expect(w.h[H.wave]).toBe(0);
    w.area.shape.fill(0);
    play(w, 1);
    expect(w.h[H.wave]).toBe(1);
  });

  it('happens in the second phase at the highest risk, which then has no change', () => {
    const { w, i } = arrived(2, 5, 85);
    expect([w.foe.phase[i], told(w, EV.phase)]).toEqual([2, [[i, 1]]]);
    w.foe.hp[i] = 100;
    play(w, 400, () => expect(told(w, EV.phase)).toEqual([]));
    expect(w.foe.phase[i]).toBe(2);
  });

  it('does not begin on a stage, where somebody has put it by hand', () => {
    const w = createWorld({ ...start(0).room, kind: 'fight', boss: undefined }, TOUGH, 'stage');
    const i = addFoe(w, KIND.snorlax, 143, 5000, 5000, 5000);
    play(w, 400);
    expect([w.foe.phase[i], warnings(w).length, outcome(w)]).toEqual([0, 0, 'running']);
  });
});

describe('the patterns', () => {
  /** The contract: shape, a, b, areas, warning at 100 % and the least. */
  const table: Record<BossPatternId, readonly [string, number, number, number, number, number]> = {
    slam: ['circle', 2560, 0, 1, 66, 64],
    slam2: ['circle', 2048, 0, 1, 60, 60],
    quake: ['ring', 5120, 1792, 1, 72, 70],
    lanes: ['lane', 10240, 512, 3, 60, 56],
    cross: ['lane', 6144, 512, 4, 60, 54],
    tail: ['circle', 2432, 0, 1, 72, 71],
    star: ['lane', 9216, 460, 6, 54, 52],
    star2: ['lane', 6144, 460, 5, 54, 52],
    ring: ['ring', 5632, 2816, 1, 66, 60],
    disc: ['circle', 2432, 0, 1, 66, 65],
  };
  const all = Object.entries(table) as [BossPatternId, (typeof table)[BossPatternId]][];

  it.each(all)('%s has its shape, and never a shorter warning', (id, row) => {
    const [shape, a, b, count, warn, least] = row;
    for (const pct of [50, 85, 100, 150]) {
      // Large enough that no wall cuts a lane.
      const w = createWorld({ ...emptyRoom(21, 21), warnPct: pct }, TOUGH, 'shapes');
      const i = addFoe(w, KIND.snorlax, 143, 10.5 * TILE, 8.5 * TILE, 5000);
      const ticks = layPattern(w, i, PATTERNS[id]);
      expect(ticks).toBe(Math.max(least, Math.floor((warn * pct) / 100)));
      const { area } = w;
      const laid = warnings(w);
      expect(laid).toHaveLength(count);
      for (const n of laid) {
        expect([area.shape[n], area.a[n], area.b[n], area.windup[n], area.windupMax[n]]).toEqual([
          AREA_SHAPE[shape as keyof typeof AREA_SHAPE],
          a,
          b,
          ticks,
          ticks,
        ]);
      }
      expect([w.foe.pattern[i], w.foe.heading[i]]).toEqual([PATTERNS[id].id, 64]);
    }
  });

  it('have the power and type of the contract', () => {
    const rows = Object.values(PATTERNS)
      .map(({ id, power, type }) => [id, power, type] as const)
      .sort(([a], [b]) => a - b);
    const types = [
      [100, 'normal'],
      [90, 'normal'],
      [90, 'ground'],
      [90, 'ground'],
      [80, 'ground'],
      [100, 'steel'],
      [90, 'ghost'],
      [90, 'dragon'],
      [90, 'dragon'],
      [90, 'ghost'],
    ] as const;
    expect(rows).toEqual(types.map(([power, type], n) => [n + 1, power, typeCode(type)]));
  });

  /** A second part is told from the first by its id, so the same one twice would never end. */
  it('never repeat themselves within a pair', () => {
    for (const { first, then } of BOSSES.flatMap(({ order }) => order.flat())) {
      expect(then).not.toBe(first);
    }
    const ids = Object.values(PATTERNS).map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('aim at where you are when they appear, and stay there', () => {
    const { w, i } = ready(1, 1, 0);
    play(w, 1);
    const before = warnings(w).map((n) => w.area.heading[n]);
    expect(before).toEqual([20, 64, 108]);
    putYou(w, w.foe.x[i]! + 3000, w.foe.y[i]!);
    play(w, 30);
    expect(warnings(w).map((n) => w.area.heading[n])).toEqual(before);
  });

  it.each(BOSSES.flatMap(({ slug }, zone) => [1, 2].map((phase) => [slug, phase, zone] as const)))(
    '%s, phase %i: come in the order of the contract, twice around',
    (_, phase, zone) => {
      const { w, i } = ready(zone as Zone, phase as 1 | 2, 0);
      const seen: string[] = [];
      const order = BOSSES[zone]!.order[phase - 1]!.flatMap(({ first, then }) =>
        then ? [first, then] : [first],
      );
      let last = 0;
      play(w, 4000, () => {
        // It has to stay in this phase.
        w.foe.hp[i] = phase === 1 ? w.foe.maxHp[i]! : 100;
        if (w.foe.state[i] !== FOE_STATE.leaping) stayNear(w, i);
        const id = w.foe.pattern[i]!;
        const isNew = id !== 0 && (id !== last || told(w, EV.warn).length > 0);
        last = id;
        if (isNew) seen.push(patternName(id)!);
        return seen.length === order.length * 2;
      });
      expect(seen).toEqual([...order, ...order]);
    },
  );

  it.each(BOSSES.map(({ slug }, zone) => [slug, zone as Zone] as const))(
    '%s: come in an order of their own when it begins with phase 2',
    (_, zone) => {
      const { w, i } = arrived(zone, 5);
      const { order, fromStart = order[1] } = BOSSES[zone]!;
      const all = fromStart.flatMap(({ first, then }) => (then ? [first, then] : [first]));
      const seen: string[] = [];
      let last = 0;
      play(w, 4000, () => {
        w.foe.hp[i] = 100;
        if (w.foe.state[i] !== FOE_STATE.leaping) stayNear(w, i);
        const id = w.foe.pattern[i]!;
        const isNew = id !== 0 && (id !== last || told(w, EV.warn).length > 0);
        last = id;
        if (isNew) seen.push(patternName(id)!);
        return seen.length === all.length * 2;
      });
      expect(seen).toEqual([...all, ...all]);
    },
  );

  // Its phase 2 has no cross alone, and beginners lost less often to it than one level below.
  it('Steelix keeps its cross when it begins with phase 2', () => {
    const { order, fromStart } = BOSSES[1]!;
    expect(fromStart).toContainEqual({ first: 'cross' });
    for (const step of order[1]) expect(fromStart).toContainEqual(step);
  });

  it.each([
    ['snorlax', 0, 0, 66],
    ['steelix', 1, 0, 34],
    ['giratina', 2, 0, 42],
    ['giratina', 2, 1, 42],
    ['giratina', 2, 2, 48],
  ] as const)(
    '%s adds the second part in time (zone index %i, step %i)',
    (_, zone, step, after) => {
      const { w, i } = ready(zone, 2, step);
      play(w, 1);
      const first = w.foe.pattern[i];
      let ticks = 0;
      until(w, () => ++ticks > 0 && w.foe.pattern[i] !== first);
      expect(ticks).toBe(after);
      expect(w.foe.state[i]).toBe(FOE_STATE.warning);
      expect(patternName(w.foe.pattern[i]!)).toBe(BOSSES[zone]!.order[1][step]!.then);
    },
  );

  it.each(
    BOSSES.flatMap(({ walk }, zone) => walk.map((ticks, n) => [zone, n + 1, ticks] as const)),
  )(
    'are followed by an opening and a walk (zone index %i, phase %i: %i ticks)',
    (zone, phase, walk) => {
      const { w, i } = ready(zone as Zone, phase as 1 | 2, 0);
      const { foe } = w;
      const keepPhase = () => {
        foe.hp[i] = phase === 1 ? foe.maxHp[i]! : 100;
        return false;
      };
      play(w, 1);
      until(w, () => keepPhase() || foe.pattern[i] === 0);
      // The hit and the end of the pattern are in the same tick.
      expect(warnings(w)).toEqual([]);
      const [x, y] = [foe.x[i]!, foe.y[i]!];
      const far = { x: x < 8000 ? 14_000 : 2500, y: y < 8000 ? 14_000 : 2500 };
      putYou(w, far.x, far.y);
      let stood = 0;
      until(w, () => keepPhase() || foe.x[i] !== x || foe.y[i] !== y || (stood++, false));
      // It thinks every fourth tick.
      expect(stood).toBeGreaterThanOrEqual(OPENING - 1);
      expect(stood).toBeLessThanOrEqual(OPENING + 4);
      let walked = stood + 1;
      until(w, () => keepPhase() || foe.cd[i] === 0 || (walked++, false));
      expect(walked).toBeLessThanOrEqual(OPENING + walk);
      expect(walked).toBeGreaterThanOrEqual(OPENING + walk - 2);
    },
  );

  const starts = [
    ['slam', 0, 0, 9],
    ['quake', 0, 1, 4.75],
    ['lanes', 1, 0, 8.5],
    ['tail', 1, 2, 2.75],
    ['star', 2, 0, 8.5],
    ['ring', 2, 1, 5.25],
    ['disc', 2, 3, 2.75],
  ] as const;
  it.each(starts)(
    '%s starts only if it reaches you (zone index %i, step %i)',
    (id, zone, step, tiles) => {
      const near = ready(zone, 1, step);
      const from = 3 * TILE;
      const place = (w: World, i: number, away: number) => {
        w.foe.x[i] = w.foe.px[i] = 8.5 * TILE;
        w.foe.y[i] = from;
        putYou(w, 8.5 * TILE, from + away);
      };
      place(near.w, near.i, tiles * TILE);
      play(near.w, 1);
      expect(patternName(near.w.foe.pattern[near.i]!)).toBe(id);

      const { w, i } = ready(zone, 1, step);
      place(w, i, tiles * TILE + 40);
      let ticks = 0;
      // It would walk up to you, so it is put back each time.
      until(w, () => {
        ticks++;
        const isNext = w.foe.step[i] !== step;
        if (!isNext) {
          expect(w.foe.pattern[i]).toBe(0);
          place(w, i, tiles * TILE + 40);
        }
        return isNext;
      });
      // Then it is the turn of the one after it.
      const count = BOSSES[zone]!.order[0].length;
      expect(w.foe.step[i]).toBe((step + 1) % count);
      expect(ticks).toBe(PATIENCE);
    },
  );

  it('need to see you, if they come along the floor', () => {
    const { w, i } = ready(1, 1, 0);
    // A pillar of the room of Steelix is at 5, 5.
    const hide = () => {
      w.foe.x[i] = 5.5 * TILE;
      w.foe.y[i] = 2.5 * TILE;
      putYou(w, 5.5 * TILE, 8 * TILE);
    };
    hide();
    play(w, 20, hide);
    expect(w.foe.pattern[i]).toBe(0);
    // Ghost attacks go through walls.
    const ghost = ready(2, 1, 0);
    ghost.w.foe.x[ghost.i] = 5.5 * TILE;
    ghost.w.foe.y[ghost.i] = 3.5 * TILE;
    putYou(ghost.w, 5.5 * TILE, 9 * TILE);
    play(ghost.w, 1);
    expect(patternName(ghost.w.foe.pattern[ghost.i]!)).toBe('star');
  });
});

/** Takes all but `free` places of the pool, with areas of yours that hurt nobody and never end. */
function fillAreas({ area }: World, free: number): void {
  let left = area.shape.filter((shape) => shape === 0).length - free;
  for (let n = AREA_CAP - 1; n >= 0 && left > 0; n--) {
    if (area.shape[n] !== 0) continue;
    area.shape[n] = AREA_SHAPE.circle;
    area.owner[n] = OWNER.hero;
    area.source[n] = 0;
    area.windup[n] = area.windupMax[n] = 5000;
    left--;
  }
}

describe('a room full of areas', () => {
  it('makes a pattern wait until six places are free', () => {
    const { w, i } = ready(2, 1, 0);
    fillAreas(w, 5);
    play(w, 10);
    expect([w.foe.pattern[i], warnings(w).length]).toEqual([0, 0]);
    w.area.shape[AREA_CAP - 1] = 0;
    play(w, 1);
    expect([patternName(w.foe.pattern[i]!), warnings(w).length]).toEqual(['star', 6]);
  });

  it.each([0, 1, 2] as const)('ends a pair after its first part (zone index %i)', (zone) => {
    const { w, i } = ready(zone, 2, 0);
    play(w, 1);
    const ticks = w.area.windup[warnings(w)[0]!]!;
    const count = warnings(w).length;
    fillAreas(w, 3);
    let waited = 0;
    until(w, () => {
      waited++;
      expect(warnings(w).length).toBeLessThanOrEqual(count);
      return w.foe.pattern[i] === 0 && w.foe.state[i] === FOE_STATE.standing;
    });
    // It rests from the hit on, not before it.
    expect(waited).toBe(ticks);
    expect(warnings(w)).toEqual([]);
    expect(w.foe.step[i]).toBe(1);
    expect(w.foe.cd[i]).toBe(OPENING + BOSSES[zone]!.walk[1]);
  });
});

describe('the leap', () => {
  /** You are in a corner of the room of Snorlax. */
  const leaping = () => {
    const { w, i } = ready(0, 1, 0);
    w.foe.x[i] = w.foe.y[i] = 6.5 * TILE;
    putYou(w, 1400, 1400);
    play(w, 1);
    return { w, i };
  };

  it('takes the last 24 ticks and ends in the middle of the circle', () => {
    const { w, i } = leaping();
    const at = warnings(w)[0]!;
    const goal = [w.area.x[at], w.area.y[at]];
    let air = 0;
    let warned = 0;
    until(w, () => {
      if (w.foe.state[i] === FOE_STATE.leaping) air++;
      else if (w.foe.state[i] === FOE_STATE.warning) warned++;
      return w.foe.pattern[i] === 0;
    });
    // In the last of them it lands, so that you see it standing after it.
    expect([warned, air]).toEqual([66 - LEAP, LEAP - 1]);
    expect([w.foe.x[i], w.foe.y[i]]).toEqual(goal);
    expect(goal).toEqual([1924, 1924]);
    expect(bossFits(w.room, w.foe.x[i]!, w.foe.y[i]!)).toBe(true);
  });

  it('goes on the same from a copy in the middle of it', () => {
    const { w, i } = leaping();
    until(w, () => w.foe.state[i] === FOE_STATE.leaping);
    play(w, 7);
    const copy = cloneWorld(w);
    const inputs = randomLog('copy', 1200).flatMap(([input, ticks]) =>
      Array<number>(ticks).fill(input),
    );
    for (const input of inputs) {
      stepWorld(w, input);
      stepWorld(copy, input);
    }
    expect(hashWorld(copy)).toBe(hashWorld(w));
  });

  it('is only for the slams', () => {
    const ids = Object.values(PATTERNS).filter(({ id }) => isLeap(id));
    expect(ids.map(({ id }) => patternName(id))).toEqual(['slam', 'slam2']);
  });
});

describe('the change of phase', () => {
  const half = ({ foe }: World, i: number) => (foe.hp[i] = Math.floor(foe.maxHp[i]! / 2));

  it.each([0, 1, 2] as const)(
    'takes everything back that was announced (zone index %i)',
    (zone) => {
      const { w, i } = ready(zone, 1, 0);
      play(w, 20);
      expect(warnings(w).length).toBeGreaterThan(0);
      fireFoeShot(w, i, 0, 85, 50, 1);
      // Yours stay.
      fillAreas(w, 10);
      const yours = w.area.owner.filter(
        (owner, n) => owner === OWNER.hero && w.area.shape[n] !== 0,
      );
      w.foe.hp[i] = Math.floor(w.foe.maxHp[i]! / 2) + 1;
      play(w, 1);
      expect(w.foe.phase[i]).toBe(1);

      half(w, i);
      play(w, 1);
      expect(told(w, EV.phase)).toEqual([[i, 2]]);
      const { foe, area, shot } = w;
      expect([foe.phase[i], foe.step[i], foe.pattern[i], foe.state[i]]).toEqual([
        2,
        0,
        0,
        FOE_STATE.standing,
      ]);
      expect(foe.cd[i]).toBe(OPENING + BOSSES[zone]!.walk[1]);
      expect(warnings(w)).toEqual([]);
      expect(area.shape.filter(Boolean)).toHaveLength(yours.length);
      const theirs = [...shot.kind.keys()].filter(
        (n) => shot.kind[n] !== 0 && shot.owner[n] === OWNER.foe,
      );
      expect(theirs).toEqual([]);

      // Nothing hurts you until the first new warning has run out.
      const taken = w.h[H.taken];
      play(w, OPENING);
      expect([w.h[H.taken], warnings(w).length]).toEqual([taken, 0]);
      // It happens once.
      play(w, 600, () => expect(told(w, EV.phase)).toEqual([]));
    },
  );

  it('waits until he has landed', () => {
    const { w, i } = ready(0, 1, 0);
    play(w, 1);
    const goal = [w.area.x[warnings(w)[0]!], w.area.y[warnings(w)[0]!]];
    until(w, () => w.foe.state[i] === FOE_STATE.leaping);
    half(w, i);
    let ticks = 0;
    until(w, () => ++ticks > 0 && w.foe.phase[i] === 2);
    expect(ticks).toBe(LEAP - 1);
    expect([w.foe.x[i], w.foe.y[i]]).toEqual(goal);
    expect([w.foe.state[i], w.foe.step[i]]).toEqual([FOE_STATE.standing, 0]);
    expect(warnings(w)).toEqual([]);
  });

  it('works with a room full of areas', () => {
    const { w, i } = ready(2, 1, 0);
    play(w, 5);
    fillAreas(w, 0);
    half(w, i);
    play(w, 1);
    expect([w.foe.phase[i], warnings(w).length]).toEqual([2, 0]);
  });
});

describe('the end', () => {
  it('comes in the tick in which the boss falls, whatever it was doing', () => {
    for (const ticks of [1, 50, 65, 90, 200]) {
      const { w, i } = ready(0, 2, 0);
      play(w, ticks);
      loseFoeHp(w, i, 99_999);
      const taken = w.h[H.taken];
      stepWorld(w, 0);
      expect([outcome(w), told(w, EV.cleared).length, w.h[H.taken]]).toEqual(['cleared', 1, taken]);
      const after = hashWorld(w);
      play(w, 100);
      expect(hashWorld(w)).toBe(after);
    }
  });

  it('is lost for you if you both fall in the same tick', () => {
    const { w, i } = ready(0, 1, 0);
    play(w, 1);
    // Both burn, and both lose their last HP to it in the same tick, as the clock is the same.
    expect(i).toBe(0);
    w.h[H.hp] = w.foe.hp[i] = 1;
    w.h[H.burnT] = w.foe.burnT[i] = 300;
    for (let n = 0; n < 40 && outcome(w) === 'running'; n++) stepWorld(w, 0);
    expect([outcome(w), bossOf(w)]).toEqual(['down', -1]);
    expect(told(w, EV.cleared)).toEqual([]);
  });
});

describe('a whole fight', () => {
  const fight = (zone: Zone, risk: RiskLevel, warnPct: number, look: Look): World => {
    const w = start(zone, risk, warnPct);
    const inputs = randomLog(`fight ${zone} ${risk}`, 4000).flatMap(([input, ticks]) =>
      Array<number>(ticks).fill(input),
    );
    for (const input of inputs) {
      w.h[H.hp] = w.h[H.maxHp]!;
      const i = bossOf(w);
      // Half of the time in each phase, and it never falls.
      if (i >= 0) w.foe.hp[i] = w.h[H.tick]! < 2000 ? w.foe.maxHp[i]! : 2000;
      stepWorld(w, input);
      look(w);
    }
    return w;
  };
  // Risk 2 makes warnings shorter, the help makes them longer.
  const settings = ([0, 1, 2] as const).flatMap((zone) =>
    ([0, 1, 2, 3, 4, 5] as const).map((risk) => [zone, risk, risk < 2 ? 160 : 85] as const),
  );

  it.each(settings)(
    'never hurts you unannounced, and it never stands in a wall (zone index %i, risk %i)',
    (zone, risk, warnPct) => {
      const least = new Map(Object.values(PATTERNS).map((pattern) => [pattern.id, pattern.least]));
      /** Ticks each area could be seen. */
      const seen = new Int32Array(AREA_CAP);
      const patterns = new Set<number>();
      let hits = 0;
      let before: World | null = null;
      fight(zone, risk, warnPct, (w) => {
        const { area, foe } = w;
        const i = bossOf(w);
        if (
          told(w, EV.hit)
            .concat(told(w, EV.crit))
            .some(([who]) => who === YOU)
        ) {
          hits++;
          const due = [...seen.keys()].filter(
            (n) => before!.area.windup[n] === 1 && seen[n]! > 0 && area.windup[n] === 0,
          );
          expect(due.length).toBeGreaterThan(0);
          for (const n of due) expect(seen[n]).toBeGreaterThanOrEqual(50);
        }
        const now = warnings(w);
        for (let n = 0; n < AREA_CAP; n++) {
          if (!now.includes(n)) {
            seen[n] = 0;
            continue;
          }
          const isNew = seen[n] === 0;
          seen[n] = seen[n]! + 1;
          if (isNew) {
            patterns.add(foe.pattern[i]!);
            expect(area.windup[n]).toBeGreaterThanOrEqual(least.get(foe.pattern[i]!)!);
          }
          // It runs down tick by tick.
          expect(area.windup[n]).toBe(area.windupMax[n]! + 1 - seen[n]!);
        }
        if (i >= 0 && foe.state[i] !== FOE_STATE.leaping) {
          expect(bossFits(w.room, foe.x[i]!, foe.y[i]!), `tick ${w.h[H.tick]}`).toBe(true);
        }
        before = cloneWorld(w);
      });
      expect(hits).toBeGreaterThan(3);
      expect(patterns.size).toBeGreaterThanOrEqual(3);
    },
    20_000,
  );

  it('is the same for the same seed and inputs', () => {
    for (const zone of [0, 1, 2] as const) {
      const [one, two] = [fight(zone, 0, 100, () => {}), fight(zone, 0, 100, () => {})];
      expect(hashWorld(one)).toBe(hashWorld(two));
      expect(hashWorld(one)).not.toBe(hashWorld(fight(zone, 5, 85, () => {})));
    }
  });
});

describe('what you do to a boss', () => {
  it('slows its walk only, not its attacks', () => {
    const ticks = (slow: (w: World, i: number) => void) => {
      const { w, i } = ready(0, 1, 0);
      w.foe.cd[i] = 48;
      w.foe.x[i] = 3000;
      putYou(w, 14_000, w.foe.y[i]!);
      slow(w, i);
      const from = w.foe.x[i]!;
      let count = 0;
      until(w, () => ++count > 0 && w.foe.cd[i] === 0);
      return [count, w.foe.x[i]! - from] as const;
    };
    const [usual, way] = ticks(() => {});
    const slows = [
      (w: World, i: number) => stunFoe(w, i, 300),
      (w: World, i: number) => slowFoe(w, i, 90, 300, STATUS.slow),
    ];
    for (const slow of slows) {
      const [count, slowWay] = ticks(slow);
      expect(count).toBe(usual);
      expect(slowWay / way).toBeGreaterThan(0.6);
      expect(slowWay / way).toBeLessThan(0.8);
    }
  });

  it('does not interrupt it', () => {
    const { w, i } = ready(1, 1, 0);
    play(w, 10);
    stunFoe(w, i, 60);
    play(w, 20);
    expect([w.foe.state[i], warnings(w).length]).toEqual([FOE_STATE.warning, 3]);
  });

  it('works with all your attacks', () => {
    const { w, i } = ready(0, 1, 0);
    const input = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 15 });
    play(w, 100, undefined, input);
    expect(w.foe.hp[i]).toBeLessThan(w.foe.maxHp[i]!);
  });
});
