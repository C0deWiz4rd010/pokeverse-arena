import { describe, expect, it } from 'vitest';
import { battleReport } from './events';
import { SEEN, addToSpecies, asSpeciesLog } from './species';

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
