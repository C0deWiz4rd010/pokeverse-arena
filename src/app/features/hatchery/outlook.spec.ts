import { describe, expect, it } from 'vitest';
import { DATA, FAMILY, animal, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import type { Animal, Egg } from '../../game/modes/hatchery/types';
import { endWeek } from '../../game/modes/hatchery/reduce';
import {
  comingOf,
  couplesOf,
  forgottenFor,
  isLate,
  isParent,
  isWorthless,
  slowStart,
} from './outlook';
import { SEED, inRun } from './page.testing';

const PIKACHU = FAMILY[0].dex;
const crowd = (size: number): Animal[] =>
  Array.from({ length: size }, (_, i) => animal('magnemite', 'n', [], { id: 20 + i }));
const egg = (id: number, left: number): Egg => ({
  ...animal('eevee', 'm', [], { id, gen: 1, from: [FAMILY[2].dex, FAMILY[2].dex] }),
  left,
  sure: false,
});
/** Eevee needs three weeks, Pikachu one. */
const FATHER = animal('pikachu', 'm', [], { id: 4 });

describe('what the end of the week brings', () => {
  it('lays no egg in a full stable, whatever sits in the nest', () => {
    const nest = { places: [1, 2, null] } as const;
    const full = inRun([...FAMILY, ...crowd(17)], [], nest);
    expect(couplesOf(full, DATA)[0]).toMatchObject({ but: 'full', egg: { dex: PIKACHU } });
    expect(comingOf(full, DATA)).toEqual({ born: [], laid: 0 });
    expect(endWeek(full, SEED, DATA).last).toMatchObject({ laid: [], full: true });
    const roomy = inRun([...FAMILY, ...crowd(16)], [], nest);
    expect(couplesOf(roomy, DATA)[0]!.but).toBeNull();
  });

  it('gives the last free place to the first of two pairs', () => {
    const state = inRun([...FAMILY, FATHER, ...crowd(15)], [], {
      places: [1, 4, 3],
      owned: { third: true, incubator: false, bracer: false },
    });
    expect(couplesOf(state, DATA).map(({ but }) => but)).toEqual([null, 'full']);
    expect(endWeek(state, SEED, DATA).last!.laid).toHaveLength(1);
  });

  it('counts an egg of one week among those that hatch now', () => {
    const eggs = [egg(8, 1), egg(9, 2)];
    const state = inRun([...FAMILY], [], { places: [1, 2, null], eggs, nextId: 10 });
    expect(comingOf(state, DATA)).toEqual({
      born: [FAMILY[2].dex, PIKACHU],
      laid: 0,
    });
    const slow = inRun([...FAMILY, FATHER], [], { places: [3, 4, null] });
    expect(comingOf(slow, DATA)).toEqual({ born: [], laid: 1 });
  });

  it('knows which egg comes after the closing day, exactly as the rules do it', () => {
    // An egg of three weeks, laid in this week: the last one that still hatches is that of week 10.
    for (const week of [9, 10, 11, 12]) {
      const start = inRun([...FAMILY, FATHER], [], { week, places: [3, 4, null] });
      const { but } = couplesOf(start, DATA)[0]!;
      let state = start;
      while (state.phase === 'week') state = endWeek(state, SEED, DATA);
      expect(state.stable.some(({ gen }) => gen > 0)).toBe(but === null);
      expect(but).toBe(week > 10 ? 'late' : null);
    }
    expect(isLate({ week: 13, weeks: 12 }, 1)).toBe(true);
    expect(isLate({ week: 12, weeks: 12 }, 1)).toBe(false);
  });

  it('calls only half of a pair that fits a parent', () => {
    const state = inRun([...FAMILY], [], { places: [1, 2, null] });
    expect([1, 2, 3].map((id) => isParent(state, id, DATA))).toEqual([true, true, false]);
    expect(isParent({ ...state, places: [1, 3, null] }, 1, DATA)).toBe(false);
  });

  it('asks for patience only while an egg is under way', () => {
    const early = inRun([...FAMILY], [order('eevee', ['wish'])], { weeks: 6, week: 2 });
    expect(slowStart(early, DATA)).toBe('nest');
    expect(slowStart({ ...early, places: [1, 3, null] }, DATA)).toBe('nest');
    expect(slowStart({ ...early, places: [1, 2, null] }, DATA)).toBe('wait');
    expect(slowStart({ ...early, eggs: [egg(8, 2)] }, DATA)).toBe('wait');
    // The report says that the stable is full, so another pair is no help.
    const full = { ...early, stable: [...FAMILY, ...crowd(17)], places: [1, 2, null] as const };
    expect(slowStart(full, DATA)).toBeNull();
    expect(slowStart({ ...early, week: 4 }, DATA)).toBeNull();
    expect(slowStart({ ...early, weeks: 12 }, DATA)).toBeNull();
  });

  it('knows a run that can bring no coins any more', () => {
    const over = { weeks: 6, week: 7, phase: 'closing' } as const;
    const child = animal('pikachu', 'm', [], { id: 9, gen: 1 });
    expect(isWorthless(inRun([...FAMILY], [order('pikachu')], over))).toBe(true);
    expect(isWorthless(inRun([...FAMILY, child], [order('pikachu')], over))).toBe(false);
    expect(isWorthless(inRun([...FAMILY], [], { weeks: 6, week: 6 }))).toBe(false);
  });

  it('names the move that training drives out, and spares the ordered ones', () => {
    const slugs = ['charm', 'sweet-kiss', 'fake-out', 'present'];
    const pupil = animal('pikachu', 'f', slugs);
    const move = moveId('agility');
    expect(forgottenFor({ orders: [] }, pupil, move)).toBe(moveId('charm'));
    const orders = [order('pikachu', ['charm'])];
    expect(forgottenFor({ orders }, pupil, move)).toBe(moveId('sweet-kiss'));
    const three = animal('pikachu', 'f', slugs.slice(1));
    expect(forgottenFor({ orders: [] }, three, move)).toBeNull();
  });
});
