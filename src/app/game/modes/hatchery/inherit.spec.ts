import { NATURES } from '../../../core/utils/natures';
import { fits, motherOf } from './compat';
import { DATA, animal, context, moveId } from './hatchery.testing';
import { childMoves, eggPreview, hatchWeeks, layEgg, learnMove, wantedMoves } from './inherit';
import type { Animal, Egg, EggContext, HatcheryState, Order, Six } from './types';

const NOBODY = new Set<number>();
const slugs = (moves: readonly (number | { id: number })[]) =>
  moves.map((move) => DATA.slug.get(typeof move === 'number' ? move : move.id));
/** The egg of two that fit, as the week change will lay it. */
function breed(a: Animal, b: Animal, over: Partial<EggContext> = {}): Egg {
  expect(fits(a, b, DATA).ok).toBe(true);
  const mother = motherOf(a, b);
  return layEgg(mother, mother === a ? b : a, context(over));
}
const order = (moves: readonly number[]): Order => ({
  no: 1,
  kind: 1,
  dex: 25,
  moves,
  nature: 0,
  stat: 0,
  from: 1,
  due: 5,
  client: 0,
});

describe('the moves of a child', () => {
  it('Charmander learns the Dragon Dance of a Dratini', () => {
    const egg = breed(animal('charmander', 'f'), animal('dratini', 'm', ['dragon-dance']));
    expect(egg.dex).toBe(4);
    expect(egg.moves).toEqual([{ id: moveId('dragon-dance'), links: 2 }]);
  });

  it('Wish goes from Togetic over Pikachu to Eevee, three lines long', () => {
    const son = breed(animal('pikachu', 'f'), animal('togetic', 'm', ['wish']), { last: 'f' });
    expect(son).toMatchObject({ dex: 25, sex: 'm', gen: 1, from: [25, 176] });
    expect(son.moves).toEqual([{ id: moveId('wish'), links: 2 }]);
    const eevee = breed(animal('eevee', 'f'), son);
    expect(eevee).toMatchObject({ dex: 133, gen: 2, from: [133, 25] });
    expect(eevee.moves).toEqual([{ id: moveId('wish'), links: 3 }]);
  });

  it('Fake Out reaches Squirtle only over Seel', () => {
    const meowth = animal('meowth', 'm', ['fake-out']);
    const squirtle = animal('squirtle', 'f');
    expect(fits(squirtle, meowth, DATA).ok).toBe(false);
    const seel = breed(animal('seel', 'f'), meowth, { last: 'f' });
    expect(slugs(seel.moves)).toEqual(['fake-out']);
    const child = breed(squirtle, seel);
    expect(child.dex).toBe(7);
    expect(child.moves).toEqual([{ id: moveId('fake-out'), links: 3 }]);
  });

  it('a Ditto passes nothing on, and a father keeps his line with it', () => {
    const pikachu = animal('pikachu', 'm', ['wish']);
    // A Ditto never knows a move; if a damaged save says so, it still gives none.
    const egg = breed(animal('ditto', 'n', ['fake-out']), pikachu);
    expect(egg).toMatchObject({ dex: 25, from: [25, 132] });
    expect(egg.moves).toEqual([{ id: moveId('wish'), links: 1 }]);
  });

  // So a chain of 4 can have been in three lines only, and the achievements speak of the chain.
  it('makes the chain longer on the way back into a line it has left', () => {
    const eevee = animal('eevee', 'm', [], { moves: [{ id: moveId('wish'), links: 3 }] });
    expect(breed(animal('pikachu', 'f'), eevee).moves).toEqual([{ id: moveId('wish'), links: 4 }]);
  });

  it('takes the longer chain when both parents know the move', () => {
    const wish = moveId('wish');
    const mother = animal('pikachu', 'f', [], { moves: [{ id: wish, links: 1 }] });
    const father = animal('togetic', 'm', [], { moves: [{ id: wish, links: 2 }] });
    expect(breed(mother, father).moves).toEqual([{ id: wish, links: 3 }]);
    const long = { ...mother, moves: [{ id: wish, links: 5 }] };
    expect(breed(long, father).moves).toEqual([{ id: wish, links: 5 }]);
  });

  it('are only egg moves of its own line, first those of the mother', () => {
    // Dragon Dance is no egg move of Pikachu; Eevee learns nothing from it either.
    const mother = animal('pikachu', 'f', ['present', 'dragon-dance']);
    const father = animal('togetic', 'm', ['wish', 'present']);
    expect(slugs(childMoves(mother, father, NOBODY, DATA))).toEqual(['present', 'wish']);
  });

  it('are at most four: wanted ones, then those of the mother', () => {
    const [a, b, c, d, e, f] = [...DATA.lines.get(25)!.egg] as [
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const mother = { dex: 25, moves: [a, b, c] };
    const father = { dex: 176, moves: [d, b, e, f] };
    expect(childMoves(mother, father, NOBODY, DATA)).toEqual([a, b, c, d]);
    expect(childMoves(mother, father, new Set([f, b]), DATA)).toEqual([b, f, a, c]);
    // Four fit as they are, wanted or not.
    expect(childMoves(mother, { dex: 176, moves: [d] }, new Set([d]), DATA)).toEqual([a, b, c, d]);
  });
});

describe('training', () => {
  it('adds a move', () => {
    expect(learnMove([1, 2, 3], 9, NOBODY)).toEqual([1, 2, 3, 9]);
    expect(learnMove([{ id: 1, links: 4 }], { id: 9, links: 1 }, NOBODY)).toEqual([
      { id: 1, links: 4 },
      { id: 9, links: 1 },
    ]);
  });

  it('forgets the first move that nobody wants', () => {
    expect(learnMove([1, 2, 3, 4], 9, NOBODY)).toEqual([2, 3, 4, 9]);
    expect(learnMove([1, 2, 3, 4], 9, new Set([1, 2]))).toEqual([1, 2, 4, 9]);
    expect(learnMove([1, 2, 3, 4], 9, new Set([1, 2, 3, 4]))).toEqual([2, 3, 4, 9]);
  });

  it('changes nothing when the move is known: its chain stays', () => {
    const moves = [{ id: 1, links: 4 }];
    expect(learnMove(moves, { id: 1, links: 1 }, NOBODY)).toBe(moves);
  });
});

describe('an egg', () => {
  const mother = animal('pikachu', 'f', [], { id: 1, nature: 3, ivs: [1, 2, 3, 4, 5, 6] });
  const father = animal('togetic', 'm', ['wish'], {
    id: 2,
    nature: 7,
    ivs: [11, 12, 13, 14, 15, 16],
  });

  it('is the same for the same seed and number, and another one for the next number', () => {
    expect(breed(mother, father)).toEqual(breed(mother, father));
    expect(breed(father, mother)).toEqual(breed(mother, father));
    expect(breed(mother, father, { eggNo: 2 })).not.toEqual(breed(mother, father));
    expect(breed(mother, father, { seed: 'hatchery:2027-01-16' })).not.toEqual(
      breed(mother, father),
    );
  });

  it('draws in a fixed order: this one was worked out with the prototype of the rules', () => {
    expect(breed(mother, father)).toEqual({
      id: 500,
      dex: 25,
      sex: 'm',
      nature: 4,
      ivs: [11, 0, 2, 4, 15, 4],
      moves: [{ id: moveId('wish'), links: 2 }],
      gen: 1,
      judged: false,
      shiny: false,
      from: [25, 176],
      left: 1,
      sure: false,
    });
  });

  it('changes with an item only where the item says so', () => {
    for (let eggNo = 0; eggNo < 200; eggNo++) {
      const plain = breed(mother, father, { eggNo });
      const stone = breed(mother, father, { eggNo, everstone: 2 });
      expect(stone).toEqual({ ...plain, nature: 7, sure: true });
      const sibling = breed(mother, father, { eggNo, last: 'f' });
      expect(sibling).toEqual({ ...plain, sex: 'm' });
      const bracer = breed(mother, father, { eggNo, bracer: [2, 5] });
      expect(bracer.ivs[5]).toBe(16);
      expect({ ...bracer, ivs: 0 }).toEqual({ ...plain, ivs: 0 });
      // Two more values come from the parents.
      const parental = bracer.ivs.filter((v, i) => v === mother.ivs[i] || v === father.ivs[i]);
      expect(parental.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('ignores items that others hold', () => {
    const plain = breed(mother, father);
    expect(breed(mother, father, { everstone: 77, bracer: [77, 3] })).toEqual(plain);
  });

  it('takes the nature of a Ditto with the Everstone', () => {
    const ditto = animal('ditto', 'n', [], { nature: 21 });
    expect(breed(ditto, father, { everstone: ditto.id })).toMatchObject({ nature: 21, sure: true });
  });

  it('has the sexes of its line', () => {
    const ditto = animal('ditto', 'n');
    const sexes = (one: Animal, other: Animal) =>
      new Set(
        Array.from({ length: 200 }, (_, eggNo) =>
          breed(one, other, { eggNo, last: eggNo % 3 ? 'f' : 'm' }),
        ).map((egg) => `${egg.dex} ${egg.sex}`),
      );
    const nidorans = [animal('nidoran-f', 'f'), animal('nidoran-m', 'm')] as const;
    expect([...sexes(...nidorans)]).toEqual(['29 f']);
    expect([...sexes(nidorans[1], ditto)]).toEqual(['32 m']);
    expect([...sexes(animal('porygon', 'n'), ditto)]).toEqual(['137 n']);
    expect(sexes(animal('pikachu', 'm'), ditto)).toEqual(new Set(['25 m', '25 f']));
  });

  it('alternates between the sexes of siblings', () => {
    let last: 'f' | 'm' | null = null;
    const sexes: string[] = [];
    for (let eggNo = 0; eggNo < 50; eggNo++) {
      const { sex }: Egg = breed(mother, father, { eggNo, last });
      sexes.push(sex);
      last = sex as 'f' | 'm';
    }
    expect(sexes.filter((sex, i) => i > 0 && sex === sexes[i - 1])).toEqual([]);
    expect(new Set(sexes)).toEqual(new Set(['f', 'm']));
  });

  it('hatches after the weeks of its line, one less with the incubator, but at least one', () => {
    expect([1, 2, 3, 4].map((hatch) => weeksWith(hatch, false))).toEqual([1, 2, 3, 4]);
    expect([1, 2, 3, 4].map((hatch) => weeksWith(hatch, true))).toEqual([1, 1, 2, 3]);
    expect(breed(mother, father).left).toBe(1);
    // Eevee: counter 35.
    const eevee = animal('eevee', 'f');
    expect(breed(eevee, animal('pikachu', 'm')).left).toBe(3);
    expect(breed(eevee, animal('pikachu', 'm'), { incubator: true }).left).toBe(2);
  });
  const weeksWith = (hatch: number, incubator: boolean) =>
    hatchWeeks({ ...DATA.lines.get(25)!, hatch: hatch as 1 | 2 | 3 | 4 }, incubator);

  it('names the line that the data do not know', () => {
    expect(() => layEgg({ ...mother, dex: 151 }, father, context())).toThrow(
      'no data for line 151',
    );
  });
});

describe('100,000 eggs', () => {
  const COUNT = 100_000;
  const lay = (mother: Animal, other: Animal) =>
    Array.from({ length: COUNT }, (_, eggNo) =>
      layEgg(mother, other, context({ seed: 'hatchery:free:odds', eggNo })),
    );
  const share = (n: number, of = COUNT) => (100 * n) / of;
  const ditto = animal('ditto', 'n', [], { ivs: [200, 200, 200, 200, 200, 200] });

  it('have as many females as the line says', () => {
    const rates = [...new Set([...DATA.lines.values()].map((line) => line.rate))];
    const mixed = rates.filter((rate) => rate > 0 && rate < 8).sort();
    expect(mixed.length).toBeGreaterThanOrEqual(4);
    for (const rate of mixed) {
      const { dex } = [...DATA.lines.values()].find((line) => line.rate === rate)!;
      const eggs = lay(animal('pikachu', 'm', [], { dex }), ditto);
      const females = share(eggs.filter((egg) => egg.sex === 'f').length);
      expect(Math.abs(females - rate * 12.5), `rate ${rate}: ${females}`).toBeLessThan(0.5);
    }
  });

  it('have every nature equally often, and half of the values from the parents', () => {
    // Values no egg can draw tell the parents apart.
    const mother = animal('pikachu', 'f', [], { ivs: [100, 100, 100, 100, 100, 100] });
    const eggs = lay(mother, ditto);

    const natures = NATURES.map((_, i) => share(eggs.filter((egg) => egg.nature === i).length));
    for (const [i, percent] of natures.entries()) {
      expect(Math.abs(percent - 4), `${NATURES[i]!.name}: ${percent}`).toBeLessThan(0.3);
    }

    const values: Six[] = eggs.map((egg) => egg.ivs);
    expect(values.every((ivs) => ivs.filter((v) => v >= 100).length === 3)).toBe(true);
    for (const stat of [0, 1, 2, 3, 4, 5]) {
      const own = values.map((ivs) => ivs[stat]!);
      expect(Math.abs(share(own.filter((v) => v >= 100).length) - 50), `${stat}`).toBeLessThan(1);
      expect(Math.abs(share(own.filter((v) => v === 100).length) - 25), `${stat}`).toBeLessThan(1);
    }
    const fresh = new Set(values.flat().filter((v) => v < 100));
    expect([Math.min(...fresh), Math.max(...fresh), fresh.size]).toEqual([0, 31, 32]);

    const shiny = eggs.filter((egg) => egg.shiny).length;
    expect(shiny).toBeGreaterThan(COUNT / 512 / 1.3);
    expect(shiny).toBeLessThan((COUNT / 512) * 1.3);
  });
});

describe('the preview of an egg', () => {
  const wish = moveId('wish');
  const mother = animal('pikachu', 'f', [], { nature: 3 });
  const father = animal('togetic', 'm', ['wish'], { nature: 7 });
  type Part = Parameters<typeof eggPreview>[2];
  const state = (over: Partial<HatcheryState> = {}): Part => ({
    pairs: [],
    items: { everstone: null, bracer: null },
    owned: { third: false, incubator: false, bracer: false },
    orders: [],
    ...over,
  });

  it('says what is certain, and only that', () => {
    const plain = { dex: 25, sex: null, moves: [wish], nature: null, weeks: 1 };
    expect(eggPreview(mother, father, state(), DATA)).toEqual(plain);
    expect(eggPreview(father, mother, state(), DATA)).toEqual(plain);
    const known = state({
      pairs: [
        [99, father.id, 'm'],
        [father.id, mother.id, 'f'],
      ],
      items: { everstone: father.id, bracer: null },
    });
    expect(eggPreview(mother, father, known, DATA)).toEqual({ ...plain, sex: 'm', nature: 7 });
  });

  it('knows the sex when the line has only one, and the incubator', () => {
    const nidorans = [animal('nidoran-f', 'f'), animal('nidoran-m', 'm')] as const;
    expect(eggPreview(...nidorans, state(), DATA)).toMatchObject({ dex: 29, sex: 'f' });
    const eevee = [animal('eevee', 'f'), animal('pikachu', 'm')] as const;
    const owned = { third: false, incubator: true, bracer: false };
    expect(eggPreview(...eevee, state(), DATA)!.weeks).toBe(3);
    expect(eggPreview(...eevee, state({ owned }), DATA)!.weeks).toBe(2);
  });

  it('is empty without a pair', () => {
    expect(eggPreview(mother, null, state(), DATA)).toBeNull();
    expect(eggPreview(null, father, state(), DATA)).toBeNull();
    expect(eggPreview(mother, mother, state(), DATA)).toBeNull();
    expect(eggPreview(animal('eevee', 'f'), father, state(), DATA)).toBeNull();
  });

  it('is what the egg then brings, for many pairs', () => {
    const lines = [...DATA.lines.values()];
    let pairs = 0;
    for (let i = 0; i < 3000; i++) {
      const pick = (salt: number) => lines[(i * 7919 + salt * 104729) % lines.length]!;
      const [one, two] = [pick(1), pick(2 + (i % 5))].map((line, k) =>
        animal('pikachu', line.rate < 0 ? 'n' : k ? 'm' : 'f', [], {
          dex: line.dex,
          nature: (i + k) % 25,
          moves: [...line.egg, ...line.level].slice(i % 3, 4 + (i % 3)).map((id) => ({
            id,
            links: 1,
          })),
        }),
      ) as [Animal, Animal];
      const orders = [order([...DATA.lines.get(one.dex)!.egg].slice(-2))];
      const everstone = i % 4 ? null : two.id;
      const last = i % 2 ? 'f' : null;
      const preview = eggPreview(
        one,
        two,
        state({
          orders,
          items: { everstone, bracer: null },
          pairs: last ? [[two.id, one.id, last]] : [],
        }),
        DATA,
      );
      expect(preview !== null).toBe(fits(one, two, DATA).ok);
      if (!preview) continue;
      pairs++;
      const egg = breed(one, two, { eggNo: i, last, everstone, wanted: wantedMoves(orders) });
      expect(egg.moves.map((move) => move.id)).toEqual(preview.moves);
      expect([egg.dex, egg.left, egg.sure]).toEqual([
        preview.dex,
        preview.weeks,
        preview.nature !== null,
      ]);
      expect(preview.sex ?? egg.sex).toBe(egg.sex);
      expect(preview.nature ?? egg.nature).toBe(egg.nature);
    }
    expect(pairs).toBeGreaterThan(300);
  });
});
