/** The rules of the Daily Run: who plays, that it is the same for everybody, and what it pays. */
import { SeededRng } from '../../core/utils/rng';
import { KITS } from './data/kits';
import {
  DAILY_COINS,
  DAILY_HEROES,
  DAILY_RISK,
  dailyCoins,
  dailyHero,
  dailyRun,
  dailySeed,
  dayNumber,
  fitToDay,
  nextStart,
  parseDayRun,
  roomsCleared,
  wasLastStart,
} from './daily';
import { ITEM_IDS } from './items';
import { buildMap } from './map';
import { offersOf, reduceRun, roomOf } from './run';
import type { RiftAction, RiftState } from './types';

const DAY = '2026-12-27';
const SEED = dailySeed(DAY);
const DAY_MS = 86_400_000;
const FIRST = Date.parse('2026-01-01');
const dayAt = (n: number) => new Date(FIRST + n * DAY_MS).toISOString().slice(0, 10);
const CLEARED: RiftAction = { t: 'cleared', hp: 60, revived: false, ticks: 600, kills: 9 };
const DOWN: RiftAction = { t: 'down', ticks: 90, kills: 3 };

/** Every state of a run in which all goes well. `choices` decides between the fights. */
function walk(day: string, choices: string): RiftState[] {
  const rng = new SeededRng(choices);
  const all = [dailyRun(day)];
  for (let s = all[0]!; s.phase !== 'end'; ) {
    const steps: Readonly<Record<string, RiftAction>> = {
      room: CLEARED,
      offer: { t: 'pick', i: rng.int(0, 2) },
      fork: { t: 'door', i: rng.int(0, 1) },
      riddle: { t: 'answer', i: rng.int(0, 2) },
    };
    s = reduceRun(s, steps[s.phase] ?? { t: 'skip' }, dailySeed(day));
    all.push(s);
  }
  return all;
}

describe('the Pokémon of the day', () => {
  it('counts days like the calendar, also over leap years and centuries', () => {
    const zero = dayNumber('1999-12-31') - Date.parse('1999-12-31') / DAY_MS;
    for (const from of ['1999-12-01', '2024-01-01', '2026-01-01', '2099-11-01']) {
      for (let n = 0; n < 500; n++) {
        const ms = Date.parse(from) + n * DAY_MS;
        expect(dayNumber(new Date(ms).toISOString().slice(0, 10)) - ms / DAY_MS).toBe(zero);
      }
    }
  });

  it('is never the one of the day before, over 20 years', () => {
    let last = dailyHero(dayAt(-1));
    for (let n = 0; n < 7305; n++) {
      const now = dailyHero(dayAt(n));
      expect(now, dayAt(n)).not.toBe(last);
      last = now;
    }
  });

  it('comes round evenly: everybody once in 16 days', () => {
    expect(DAILY_HEROES).toHaveLength(16);
    const size = DAILY_HEROES.length;
    const start = Array.from({ length: size }, (_, n) => n).find(
      (n) => dayNumber(dayAt(n)) % size === 0,
    )!;
    for (let round = 0; round < 50; round++) {
      const own = Array.from({ length: size }, (_, n) =>
        dailyHero(dayAt(start + round * size + n)),
      );
      expect([...own].sort((a, b) => a - b)).toEqual([...DAILY_HEROES].sort((a, b) => a - b));
    }
  });

  it('is nobody with whom beginners hardly get past the first boss', () => {
    const left = KITS.map(({ slug, species }) => [species, slug] as const)
      .filter(([species]) => !DAILY_HEROES.includes(species))
      .map(([, slug]) => slug);
    expect(left).toEqual(['marowak', 'tyranitar']);
  });
});

describe('a Daily Run', () => {
  it('is the same for everybody on a day, and another one on the next', () => {
    expect(dailyRun(DAY)).toEqual(dailyRun(DAY));
    expect(SEED).toBe('rift-2026-12-27');
    expect(dailyRun(DAY)).toMatchObject({
      species: dailyHero(DAY),
      daily: true,
      risk: DAILY_RISK,
      perks: { hp: 0, rerolls: 0, sparks: 0 },
      room: 0,
      phase: 'room',
    });
    const first = roomOf(dailyRun(DAY), SEED);
    expect(first).toEqual(roomOf(dailyRun(DAY), SEED));
    expect(first).not.toEqual(roomOf(dailyRun(DAY), dailySeed('2026-12-28')));
    expect(buildMap(SEED)).not.toEqual(buildMap(dailySeed('2026-12-28')));
  });

  it('deals the same cards for the same choices', () => {
    const cards = (all: RiftState[]) =>
      all.flatMap((s) => (s.phase === 'offer' || s.phase === 'shop' ? [offersOf(s, SEED)] : []));
    const [a, b, c] = ['x', 'x', 'y'].map((choices) => walk(DAY, choices));
    expect(b).toEqual(a);
    expect(cards(b!)).toEqual(cards(a!));
    expect(cards(c!)).not.toEqual(cards(a!));
  });

  it('can bring every item, also those that have to be bought', () => {
    const { items } = dailyRun(DAY).perks;
    const seen = new Set<string>();
    for (let n = 0; n < 120; n++) {
      const day = dayAt(n);
      for (const s of walk(day, day)) {
        if (s.phase !== 'offer' && s.phase !== 'shop') continue;
        for (const card of offersOf(s, dailySeed(day))) if (card.t === 'item') seen.add(card.id);
      }
    }
    expect(items).toHaveLength(4);
    expect([...seen].sort()).toEqual([...ITEM_IDS].sort());
  });

  it('comes back from its save with what is the same for everybody', () => {
    const s = walk(DAY, 'save').find(({ room, phase }) => room === 6 && phase === 'room')!;
    const load = (change: object = {}) => {
      const raw: unknown = JSON.parse(JSON.stringify({ ...s, ...change }));
      const parsed = parseDayRun(raw);
      return parsed && fitToDay(parsed, SEED, DAY);
    };
    expect(load()).toEqual(s);
    const forged = { daily: false, risk: 0, perks: { hp: 3, rerolls: 3, sparks: 3, items: [] } };
    expect(load(forged)).toEqual(s);
    expect(load({ room: 99 })).toBeNull();
    for (const raw of [null, 'x', [], 5]) expect(parseDayRun(raw)).toBeNull();
    // A seed that is not that of its day, and a run without a day.
    expect(fitToDay(s, SEED, '2026-12-26')).toBeNull();
    expect(fitToDay(s, 'abc', DAY)).toBeNull();
    expect(fitToDay(s, SEED)).toBeNull();
  });
});

describe('going on with a Daily Run', () => {
  it('is free once, costs half your HP the second time and the run the third time', () => {
    let s = walk(DAY, 'again').find(({ room, phase }) => room === 3 && phase === 'room')!;
    const { hp } = s;
    const seen = [];
    while (s.phase === 'room') {
      const next = nextStart(s);
      expect(wasLastStart(s)).toBe(false);
      s = reduceRun(s, { t: 'resume' }, SEED);
      seen.push([next, s.phase, s.hp]);
    }
    expect(seen).toEqual([
      ['free', 'room', hp],
      ['half', 'room', Math.floor(hp / 2)],
      ['defeat', 'end', 0],
    ]);
    expect(dailyCoins(s)).toBe(0);
    // The same words would be wrong for a free run and for a fight that was lost.
    expect([wasLastStart(s), wasLastStart({ ...s, daily: false })]).toEqual([true, false]);
    expect(wasLastStart({ ...s, roomRestarts: 2 })).toBe(false);
  });

  it('begins to count anew in the next room, and costs nothing between the rooms', () => {
    let s = reduceRun(dailyRun(DAY), { t: 'resume' }, SEED);
    expect(nextStart(s)).toBe('half');
    s = reduceRun(s, CLEARED, SEED);
    expect([s.phase, nextStart(s)]).toEqual(['offer', 'free']);
    expect(reduceRun(s, { t: 'resume' }, SEED)).toBe(s);
    while (s.phase !== 'room') {
      s = reduceRun(s, s.phase === 'offer' ? { t: 'pick', i: 0 } : { t: 'door', i: 0 }, SEED);
    }
    expect([s.room, nextStart(s)]).toEqual([1, 'free']);
  });
});

describe('what a Daily Run brings', () => {
  it('counts the rooms behind you, the same before and after you end it', () => {
    let rooms = 0;
    for (const s of walk(DAY, 'rooms')) {
      const now = roomsCleared(s, SEED);
      expect(now).toBeGreaterThanOrEqual(rooms);
      expect(now - s.room).toBeLessThanOrEqual(1);
      rooms = now;
      if (s.phase === 'end') continue;
      expect(roomsCleared(reduceRun(s, { t: 'quit' }, SEED), SEED), `${s.room} ${s.phase}`).toBe(
        now,
      );
    }
    expect(rooms).toBe(15);
  });

  it('pays every zone that was cleared, and winning on top', () => {
    const states = walk(DAY, 'coins');
    const lost = states
      .filter(({ phase }) => phase === 'room')
      .map((s) => {
        const end = reduceRun(s, DOWN, SEED);
        expect(roomsCleared(end, SEED)).toBe(s.room);
        return [s.room, dailyCoins(end)] as const;
      });
    for (const [room, coins] of lost) expect(coins).toBe(room < 5 ? 0 : room < 10 ? 20 : 40);
    expect(lost.at(-1)).toEqual([14, 40]);
    const won = states.at(-1)!;
    expect([won.won, dailyCoins(won)]).toEqual([true, 80]);
    expect(DAILY_COINS.most).toBe(3 * DAILY_COINS.zone + DAILY_COINS.won);
  });

  it('pays nothing for a run you end yourself, wherever you are', () => {
    for (const s of walk(DAY, 'quit')) {
      if (s.phase === 'end') continue;
      expect(dailyCoins(s)).toBe(0);
      expect(dailyCoins(reduceRun(s, { t: 'quit' }, SEED))).toBe(0);
    }
  });
});
