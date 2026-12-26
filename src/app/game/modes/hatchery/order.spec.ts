import { animal, moveId, order as orderOf } from './hatchery.testing';
import { BIG, factOf, meets, orderPoints } from './order';
import type { Egg, Order, Six } from './types';

const wish = moveId('wish');
const child = animal('pikachu', 'm', ['wish'], { gen: 1, nature: 3 });
const order = (over: Partial<Order> = {}) => orderOf('pikachu', ['wish'], over);
const values = (first: number): Six => [first, 31, 31, 31, 31, 31];

describe('what fulfils an order', () => {
  it('is the line with all wanted moves, whatever else it knows', () => {
    expect(meets(factOf(child), order())).toBe(true);
    expect(meets(factOf(child), order({ kind: 0, moves: [] }))).toBe(true);
    expect(meets(factOf(child), order({ dex: 133 }))).toBe(false);
    expect(meets(factOf(child), order({ moves: [wish, moveId('fake-out')] }))).toBe(false);
  });

  it('must have hatched in this run', () => {
    expect(meets(factOf({ ...child, gen: 0 }), order())).toBe(false);
  });

  it('needs the nature only for the big order', () => {
    expect(meets(factOf(child), order({ kind: BIG }))).toBe(false);
    expect(meets(factOf(child), order({ kind: BIG, nature: 3 }))).toBe(true);
  });
});

describe('what is known', () => {
  const egg: Egg = { ...child, left: 2, sure: false };

  it('hides the nature of an egg, unless the Everstone made it', () => {
    expect(factOf(egg)).toMatchObject({ nature: -1, wait: 2, hatched: true });
    expect(factOf({ ...egg, sure: true }).nature).toBe(3);
  });

  it('hides the nature of an animal that has just hatched, when asked', () => {
    expect(factOf(child)).toMatchObject({ nature: 3, wait: 0 });
    expect(factOf(child, true).nature).toBe(-1);
  });

  it('never fulfils the big order with a hidden nature', () => {
    expect(meets(factOf(egg), order({ kind: BIG, nature: 3 }))).toBe(false);
  });
});

describe('the points', () => {
  it.each<[string, number, Partial<Order>, number, number]>([
    ['a line', 20, { kind: 0, moves: [] }, 0, 100],
    ['a move', 20, {}, 0, 150],
    ['the nature', 20, {}, 5, 190],
    ['a value of 21', 21, {}, 0, 155],
    ['a value of 31', 31, {}, 0, 205],
    ['a poor value', 0, {}, 0, 150],
    ['the big order, twice', 31, { kind: BIG, moves: [wish, 1] }, 5, 590],
  ])('%s', (_, value, over, nature, points) => {
    expect(orderPoints({ nature, ivs: values(value) }, order(over))).toBe(points);
  });
});
