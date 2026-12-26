import { countsCoverage } from '../../../../testing/coverage';
import { SeededRng } from '../../../core/utils/rng';
import { check } from './check';
import { fits, motherOf, type Mate } from './compat';
import {
  DATA,
  animal,
  dexOf,
  eggMovesOf,
  factsWith,
  moveId,
  order,
  randomStable,
} from './hatchery.testing';
import { certainSex, childMoves, hatchWeeks } from './inherit';
import { cheapest, work } from './solver';
import { fill } from './timetable';
import type { Facts, Order, Sex } from './types';

const wish = moveId('wish');
const pair = [animal('pikachu', 'f', [], { id: 1 }), animal('togetic', 'm', ['wish'], { id: 2 })];
const eevee = animal('eevee', 'f', [], { id: 3 });
const wishFor = (facts: Facts, limit = 8, luck = false) =>
  cheapest(facts, { moves: [wish], nature: null }, limit, DATA, luck);

describe('the way to a child', () => {
  it('is one pair when a parent has the move', () => {
    expect(wishFor(factsWith(pair, [])).get(dexOf('pikachu'))).toEqual({
      weeks: 1,
      steps: [
        {
          t: 'breed',
          mother: { own: 1 },
          father: { own: 2 },
          dex: dexOf('pikachu'),
          sex: null,
          holder: 0,
        },
      ],
    });
  });

  it('goes over a line in between, with a week more for the right sex', () => {
    const way = wishFor(factsWith([...pair, eevee], [])).get(dexOf('eevee'))!;
    // Two eggs of one week each, and three weeks for Eevee.
    expect(way.weeks).toBe(5);
    expect(way.steps).toHaveLength(2);
    expect(way.steps[0]).toMatchObject({ dex: dexOf('pikachu'), sex: 'm' });
    expect(way.steps[1]).toMatchObject({ mother: { own: 3 }, father: { step: 0 } });
  });

  it('knows the sex of the next egg of a pair that has laid', () => {
    const facts = (last: 'f' | 'm') => factsWith([...pair, eevee], [], { pairs: [[1, 2, last]] });
    expect(wishFor(facts('f')).get(dexOf('eevee'))?.weeks).toBe(4);
    expect(wishFor(facts('m')).get(dexOf('eevee'))?.weeks).toBe(5);
  });

  it('starts with training when nobody has the move, and gives the Everstone', () => {
    const untrained = [pair[0]!, { ...pair[1]!, moves: [], nature: 9 }];
    const way = cheapest(factsWith(untrained, []), { moves: [wish], nature: 9 }, 8, DATA).get(25)!;
    expect(way.weeks).toBe(2);
    expect(way.steps[0]).toEqual({ t: 'train', who: { own: 2 }, move: wish });
    expect(way.steps[1]).toMatchObject({ father: { step: 0 }, holder: 2 });
  });

  it('keeps to the limit', () => {
    const facts = factsWith([...pair, eevee], []);
    expect(wishFor(facts, 4).has(dexOf('eevee'))).toBe(false);
    expect(wishFor(facts, 5).has(dexOf('eevee'))).toBe(true);
    expect(wishFor(facts, -1).size).toBe(0);
  });

  it('with luck takes the first egg and does not wait for one parent after the other', () => {
    expect(wishFor(factsWith([...pair, eevee], []), 8, true).get(dexOf('eevee'))?.weeks).toBe(4);
  });

  it('counts its work', () => {
    work.searches = 0;
    wishFor(factsWith(pair, []));
    wishFor(factsWith(pair, []));
    expect(work.searches).toBe(2);
    expect(work.mostFacts).toBeGreaterThan(0);
  });
});

/** Many stables in a row, each with its own wanted moves. */
function* stables(count: number, size: number, moves: number) {
  for (let i = 0; i < count; i++) {
    const rng = new SeededRng(`stable ${i}`);
    const animals = randomStable(rng, size);
    const wanted = rng.shuffle(eggMovesOf(animals)).slice(0, moves);
    yield { i, animals, facts: factsWith(animals, []), wanted, rng };
  }
}

/**
 * The same costs without any order of work: all pairs of all facts again and again until nothing
 * gets cheaper. It asks the rules of the game, not those of the search.
 */
function slowest(facts: Facts, moves: readonly number[], limit: number): Map<number, number> {
  type Slow = Mate & { moves: readonly number[]; hatched: boolean; weeks: number };
  const best = new Map<string, Slow>();
  const children = new Map<number, number>();
  let isNew = true;
  const offer = (one: Slow): void => {
    if (one.weeks > limit) return;
    const key = [one.dex, one.sex, ...[...one.moves].sort()].join();
    const old = best.get(key);
    if (old && old.weeks <= one.weeks) return;
    best.set(key, { ...one, id: old?.id ?? best.size + 1 });
    isNew = true;
  };
  for (const one of facts.animals)
    offer({ ...one, moves: one.moves.filter((move) => moves.includes(move)), weeks: one.wait });
  while (isNew) {
    isNew = false;
    const all = [...best.values()];
    for (const one of all) {
      for (const move of moves)
        if (!one.moves.includes(move) && DATA.lines.get(one.dex)?.level.has(move))
          offer({ ...one, moves: [...one.moves, move], weeks: one.weeks + 1 });
      for (const two of all) {
        if (!fits(one, two, DATA).ok || motherOf(one, two) !== one) continue;
        const line = DATA.lines.get(one.dex)!;
        const known = childMoves(one, two, new Set(moves), DATA);
        const weeks = one.weeks + two.weeks + hatchWeeks(line, facts.incubator);
        if (known.length === moves.length && weeks <= limit)
          children.set(line.dex, Math.min(weeks, children.get(line.dex) ?? weeks));
        const sure = certainSex(line, null);
        for (const sex of (sure ? [sure] : ['f', 'm']) as Sex[])
          offer({ ...one, sex, moves: known, hatched: true, weeks: weeks + (sure ? 0 : 1) });
      }
    }
  }
  return children;
}

/** Every line that somebody with luck could deliver with the move, playing out all weeks. */
function reachable(facts: Facts, move: number, limit: number): Set<number> {
  type One = Mate & { knows: boolean; hatched: boolean; wait: number };
  const seen = new Set<string>();
  const found = new Set<number>();
  const play = (stable: readonly One[], week: number): void => {
    const names = stable.map((o) => `${o.dex}${o.sex}${Number(o.knows)}${o.wait}${+o.hatched}`);
    const key = `${week} ${names.sort().join()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const there = stable.filter(({ wait }) => wait === 0);
    // An order never asks for a move that the line learns by itself.
    for (const one of there)
      if (one.hatched && one.knows && DATA.lines.get(one.dex)!.egg.has(move)) found.add(one.dex);
    if (week === limit) return;
    const eggs: (One | null)[] = [null];
    const parents: (readonly One[])[] = [[]];
    for (const mother of there)
      for (const father of there) {
        if (!fits(mother, father, DATA).ok || motherOf(mother, father) !== mother) continue;
        const line = DATA.lines.get(mother.dex)!;
        const moves = [mother, father].map(({ dex, knows }) => ({
          dex,
          moves: knows ? [move] : [],
        }));
        const knows = childMoves(moves[0]!, moves[1]!, new Set([move]), DATA).length > 0;
        const sure = certainSex(line, null);
        const wait = hatchWeeks(line, facts.incubator);
        for (const sex of (sure ? [sure] : ['f', 'm']) as Sex[]) {
          eggs.push({ id: stable.length + 1, dex: line.dex, sex, knows, hatched: true, wait });
          parents.push([mother, father]);
        }
      }
    eggs.forEach((egg, i) => {
      const free = there.filter(
        (one) =>
          !parents[i]!.includes(one) && !one.knows && DATA.lines.get(one.dex)?.level.has(move),
      );
      for (const trainee of [null, ...free]) {
        const next = [...stable, ...(egg ? [egg] : [])].map((one) => ({
          ...one,
          knows: one.knows || one === trainee,
          wait: Math.max(0, one.wait - 1),
        }));
        play(next, week + 1);
      }
    });
  };
  play(
    facts.animals.map((one) => ({ ...one, knows: one.moves.includes(move) })),
    0,
  );
  return found;
}

describe('compared with brute force', () => {
  it('finds the same lines in the same number of weeks: 100 stables of 4 animals', () => {
    let found = 0;
    for (const { i, facts, wanted } of stables(100, 4, 2)) {
      for (const moves of [[], [wanted[0]!], wanted]) {
        const ways = cheapest(facts, { moves, nature: null }, 7, DATA);
        const weeks = new Map([...ways].map(([dex, way]) => [dex, way.weeks]));
        expect(weeks, `stable ${i}, moves ${moves.join()}`).toEqual(slowest(facts, moves, 7));
        found += weeks.size;
      }
    }
    expect(found).toBeGreaterThan(100);
  });

  it('calls nothing impossible that somebody with luck could do', () => {
    // Every week that could be played is played, which is ten times slower while coverage counts.
    const count = countsCoverage() ? 30 : 100;
    let some = 0;
    for (const { i, animals, facts: own } of stables(count, 4, 1)) {
      const facts = { ...own, incubator: true };
      for (const move of eggMovesOf(animals)) {
        const isKnown = animals.some(
          ({ dex, moves }) =>
            moves.some(({ id }) => id === move) || DATA.lines.get(dex)!.level.has(move),
        );
        if (!isKnown) continue;
        const lucky = [...cheapest(facts, { moves: [move], nature: null }, 3, DATA, true).keys()];
        const real = reachable(facts, move, 3);
        expect(lucky, `stable ${i}, move ${move}`).toEqual(expect.arrayContaining([...real]));
        some += real.size;
      }
    }
    expect(some).toBeGreaterThan(count);
  });
});

describe('200 stables', () => {
  /** What the search proposes for single moves and pairs of moves, as notes with one plan. */
  const proposals = function* () {
    for (const { animals, facts, rng } of stables(200, 6, 0)) {
      const moves = rng.shuffle(eggMovesOf(animals));
      const nature = rng.pick(animals).nature;
      const wants = [
        { moves: [], nature: null },
        ...moves.slice(0, 40).map((move) => ({ moves: [move], nature: null })),
        ...moves.slice(0, 40).map((move, i) => ({ moves: [move, moves[i + 40]!], nature })),
      ].filter((want) => want.moves.every(Boolean));
      for (const want of wants)
        for (const [dex, { steps }] of cheapest(facts, want, 8, DATA)) {
          const kind: Order['kind'] = want.nature === null ? 1 : 3;
          const asked = { ...order('eevee'), kind, dex, moves: want.moves, nature };
          const known = { ...facts, orders: [asked] };
          const plans = [{ no: 1, claim: null, steps }];
          yield { note: { plans, rows: fill(plans, [], known, DATA) }, facts: known };
        }
    }
  };

  it('give only ways that the checker accepts, and none of them with a row less', () => {
    let count = 0;
    let shorter = 0;
    for (const { note, facts } of proposals()) {
      const verdict = check(note, facts, DATA);
      if (!('ends' in verdict)) expect.fail(`${verdict.why}: ${JSON.stringify(note)}`);
      count++;
      for (const [i, row] of note.rows.entries()) {
        if (!row[0] && !row[1]) continue;
        const rows = note.rows.map((one, k): typeof one => (k === i ? [null, null] : one));
        if ('ends' in check({ ...note, rows }, facts, DATA)) shorter++;
      }
    }
    expect(count).toBeGreaterThan(1000);
    expect(shorter).toBe(0);
  });
});
