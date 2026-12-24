import { describe, expect, it } from 'vitest';
import { battleReport } from './events';
import {
  EVOLVED,
  SEEN,
  addToSpecies,
  asSpeciesLog,
  starCounts,
  starsOf,
  type SpeciesRec,
} from './species';

const battle = (won: boolean, used: number[], foes: number[]) =>
  battleReport({
    mode: 'quick',
    won,
    turns: 1,
    used: used.map((id) => ({ id, types: [] })),
    foes: foes.map((id) => ({ id, types: [] })),
  });

describe('species log', () => {
  it('counts battles and wins with a species and marks opponents as met', () => {
    let log = addToSpecies({}, battle(true, [6, 6, 25], [9]));
    log = addToSpecies(log, battle(false, [6], [25]));
    expect(log).toEqual({ 6: [0, 2, 1], 25: [SEEN, 1, 1], 9: [SEEN, 0, 0] });
  });

  it('ignores forms and fusions and stops counting at 999', () => {
    const log = addToSpecies({ 6: [0, 999, 999] }, battle(true, [6, 10034], [60009]));
    expect(log).toEqual({ 6: [0, 999, 999] });
  });

  it('marks species as met and as evolved into, next to what is already known', () => {
    let log = addToSpecies({ 5: [0, 3, 2] }, { kind: 'evolve', to: 5 });
    log = addToSpecies(log, { kind: 'seen', dex: 5 });
    log = addToSpecies(log, { kind: 'seen', dex: 9 });
    expect(log).toEqual({ 5: [SEEN | EVOLVED, 3, 2], 9: [SEEN, 0, 0] });
    expect(asSpeciesLog(log)).toEqual(log);
  });

  it('leaves the log alone when nothing is new and for forms', () => {
    const log = { 9: [SEEN | EVOLVED, 0, 0] as const };
    expect(addToSpecies(log, { kind: 'seen', dex: 9 })).toBe(log);
    expect(addToSpecies(log, { kind: 'evolve', to: 9 })).toBe(log);
    expect(addToSpecies(log, { kind: 'seen', dex: 10034 })).toBe(log);
    expect(addToSpecies(log, { kind: 'evolve', to: 0 })).toBe(log);
  });

  it('drops damaged entries and unknown numbers when reading', () => {
    expect(
      asSpeciesLog({
        6: [1, 3, 2],
        7: [0, 2, 9],
        8: [0, 0, 0],
        9: 'x',
        10: [null, -4, 1],
        0: [1, 1, 1],
        1026: [1, 1, 1],
        __proto__x: [1, 1, 1],
      }),
    ).toEqual({ 6: [1, 3, 2], 7: [0, 2, 2] });
    for (const bad of [null, [], 'x']) expect(asSpeciesLog(bad)).toBeUndefined();
  });

  it('stays small with every species in it', () => {
    const log = Object.fromEntries(Array.from({ length: 1025 }, (_, i) => [i + 1, [1, 999, 999]]));
    expect(JSON.stringify(asSpeciesLog(log)).length).toBeLessThan(21_000);
  });
});

describe('research stars', () => {
  const done = (rec: SpeciesRec | undefined, caught = false) =>
    starsOf(rec, caught)
      .filter((star) => star.done)
      .map((star) => star.id);

  it.each<[string, SpeciesRec | undefined, boolean, string[]]>([
    ['nothing', undefined, false, []],
    ['met', [SEEN, 0, 0], false, ['seen']],
    ['caught before counting began', undefined, true, ['seen', 'caught']],
    ['fought with and lost', [0, 1, 0], false, ['seen', 'used']],
    ['four wins', [0, 9, 4], false, ['seen', 'used', 'won']],
    ['five wins', [0, 5, 5], false, ['seen', 'used', 'won', 'trained']],
    ['evolved into, never fought', [EVOLVED, 0, 0], true, ['seen', 'caught', 'trained']],
    ['everything', [SEEN, 7, 6], true, ['seen', 'caught', 'used', 'won', 'trained']],
  ])('%s', (_, rec, caught, stars) => expect(done(rec, caught)).toEqual(stars));

  it('counts wins up to the goal', () => {
    const trained = (rec: SpeciesRec) => starsOf(rec, false).at(-1);
    expect(trained([0, 4, 2])).toMatchObject({ have: 2, need: 5 });
    expect(trained([0, 40, 30])).toMatchObject({ have: 5, need: 5 });
    expect(trained([EVOLVED, 1, 1])).toMatchObject({ have: 5, need: 5 });
  });
});

describe('starCounts', () => {
  it('counts the stars of every known or caught species and leaves out the rest', () => {
    const counts = starCounts({ 6: [SEEN, 0, 0], 25: [0, 9, 5] }, new Set([25, 150]));
    expect(counts).toEqual(
      new Map([
        [6, 1],
        [25, 5],
        [150, 2],
      ]),
    );
  });
});
