import { describe, expect, it } from 'vitest';
import {
  DATA,
  FAMILY,
  animal,
  dexOf,
  moveId,
  order,
} from '../../game/modes/hatchery/hatchery.testing';
import { BIG, orderPoints } from '../../game/modes/hatchery/order';
import type { Animal, Egg } from '../../game/modes/hatchery/types';
import { eggFor, helps, needsOf, orderFor, readyFor, uncovered, worthOf } from './needs';
import { inRun } from './page.testing';

const states = (needs: ReturnType<typeof needsOf>) => needs.map(({ t, state }) => `${t} ${state}`);
const egg = (over: Partial<Egg>): Egg => ({
  ...animal('eevee', 'm', [], { gen: 1, from: [dexOf('eevee'), dexOf('eevee')] }),
  left: 2,
  sure: false,
  ...over,
});

describe('what an order still needs', () => {
  const wish = order('eevee', ['wish']);

  it('finds the mother of the line and who knows the move', () => {
    const [mother, move] = needsOf(inRun(FAMILY, [wish]), wish, DATA);
    expect(mother).toMatchObject({ state: 'here', who: { id: 3 } });
    expect(move).toMatchObject({ t: 'move', move: moveId('wish'), state: 'here', who: { id: 2 } });
  });

  it('takes a male of the line for a parent only with a Ditto', () => {
    const plain = order('eevee');
    const male = animal('eevee', 'm', [], { id: 4 });
    const ditto = animal('ditto', 'n', [], { id: 5 });
    expect(states(needsOf(inRun([male], [plain]), plain, DATA))[0]).toBe('line missing');
    expect(states(needsOf(inRun([male, ditto], [plain]), plain, DATA))[0]).toBe('line here');
  });

  it('does not count on a Ditto for a move, for it passes on none', () => {
    const [male, able] = [[], ['wish']].map((moves, i) =>
      animal('eevee', 'm', moves, { id: 4 + i }),
    );
    const ditto = animal('ditto', 'n', [], { id: 6 });
    const line = (stable: Animal[]) => needsOf(inRun(stable, [wish]), wish, DATA)[0];
    // Pikachu 10 knows Wish, but only a female Eevee can get it from him.
    const son = animal('pikachu', 'm', ['wish'], { id: 10 });
    expect(line([male!, ditto, son])).toMatchObject({ state: 'missing', who: null });
    expect(line([male!, able!, ditto])).toMatchObject({ state: 'here', who: { id: 5 } });
    // A female needs nobody special, so she is named first.
    const female = animal('eevee', 'f', [], { id: 12 });
    expect(line([able!, ditto, female])).toMatchObject({ state: 'here', who: { id: 12 } });
  });

  it('knows who could learn a move, who is in an egg, and what nobody has', () => {
    const line = [...DATA.lines.values()].find(({ level, rate }) => level.size && rate > 0)!;
    const [id, dex] = [[...line.level][0]!, line.dex];
    const asked = { ...wish, moves: [id] };
    const pupil = { ...animal('eevee', 'm', [], { id: 7 }), dex };
    expect(states(needsOf(inRun([pupil], []), asked, DATA))).toEqual([
      'line missing',
      'move learn',
    ]);
    const eggs = [egg({ id: 8, sex: 'f', moves: [{ id, links: 1 }] })];
    expect(states(needsOf(inRun([], [], { eggs, nextId: 9 }), asked, DATA))).toEqual([
      'line egg',
      'move egg',
    ]);
    expect(states(needsOf(inRun([], []), asked, DATA))).toEqual(['line missing', 'move missing']);
  });

  it('asks for the nature only for the big order', () => {
    const big = order('eevee', ['wish'], { no: 0, kind: BIG, nature: 7 });
    expect(states(needsOf(inRun(FAMILY, [big]), big, DATA))).toContain('nature here');
    const other = { ...big, nature: 9 };
    expect(states(needsOf(inRun(FAMILY, [other]), other, DATA))).toContain('nature missing');
  });

  it('offers who hatched here, the best first, and the next egg', () => {
    const plain = order('eevee', [], { nature: 7 });
    const [a, b] = [4, 7].map((nature, i) =>
      animal('eevee', 'f', [], { id: 10 + i, gen: 1, nature }),
    );
    const eggs = [egg({ id: 20, left: 3 }), egg({ id: 21, left: 1 })];
    const state = inRun([...FAMILY, a!, b!], [plain], { eggs, nextId: 30 });
    // Eevee 3 is of the line too, but did not hatch here.
    expect(readyFor(state, plain).map(({ animal: { id } }) => id)).toEqual([11, 10]);
    expect(eggFor(state, plain)?.id).toBe(21);
    expect(uncovered(state).orders).toEqual([]);
    expect(uncovered({ ...state, stable: FAMILY, eggs: [] }).orders).toEqual([plain]);
  });

  it('never promises a nature that nobody knows yet', () => {
    const big = order('eevee', [], { no: 0, kind: BIG, nature: 7 });
    const eggs = [egg({ id: 20, nature: 7 })];
    expect(eggFor({ eggs, week: 1 }, big)).toBeNull();
    expect(eggFor({ eggs: [{ ...eggs[0]!, sure: true }], week: 1 }, big)?.id).toBe(20);
  });

  it('counts only a child that hatches in time', () => {
    const soon = order('eevee', [], { due: 6 });
    const eggs = [egg({ id: 20, left: 2 })];
    expect(eggFor({ eggs, week: 4 }, soon)?.id).toBe(20);
    expect(eggFor({ eggs, week: 5 }, soon)).toBeNull();
    const child = { dex: soon.dex, moves: [], nature: null, weeks: 2 };
    expect(orderFor({ orders: [soon], week: 4 }, child)).toBe(soon);
    expect(orderFor({ orders: [soon], week: 5 }, child)).toBeNull();
  });

  it('knows who helps and what an order can bring', () => {
    expect(FAMILY.map((one) => helps(one, wish, DATA))).toEqual([false, true, true]);
    expect(worthOf(wish)).toEqual([150, 245]);
    const big = order('eevee', ['wish'], { kind: BIG, nature: 7 });
    expect(worthOf(big)[0]).toBe(orderPoints({ nature: 7, ivs: [0, 0, 0, 0, 0, 0] }, big));
  });
});
