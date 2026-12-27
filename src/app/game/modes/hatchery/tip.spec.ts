import { DATA, FAMILY, animal, dexOf, moveId, order, running } from './hatchery.testing';
import { reduce } from './reduce';
import { actionsOf, tipOf } from './tip';
import type { HatcheryState } from './types';
import { breaks } from './week';

const SEED = 'hatchery:free:1';
const WISH = moveId('wish');
const tip = (state: HatcheryState) => tipOf(state, DATA);
/** Press what the tip says. */
const follow = (state: HatcheryState) =>
  actionsOf(state, tip(state)).reduce((now, action) => reduce(now, action, SEED, DATA), state);

const EEVEE = order('eevee', ['wish'], { due: 6 });

describe('the tip', () => {
  it('first says who can be delivered, and takes the better one', () => {
    const son = animal('pikachu', 'm', [], { id: 8, gen: 1 });
    const better = animal('pikachu', 'f', [], { id: 9, gen: 1, nature: 5 });
    const state = running([...FAMILY, son, better], [order('pikachu')]);
    expect(tip(state)).toEqual({ t: 'deliver', no: 1, id: 9 });
    expect(follow(state).points).toBe(140);
  });

  it('never gives an animal away that another order needs', () => {
    const son = animal('pikachu', 'm', ['wish'], { id: 8, gen: 1 });
    const state = running(
      [...FAMILY, son],
      [{ ...EEVEE, due: 4 }, order('pikachu', [], { no: 2, due: 9 })],
    );
    expect(tip(state)).toMatchObject({ t: 'pair', mother: 3, father: 8 });
  });

  it('names the pair and what it is good for', () => {
    const state = running(FAMILY, [EEVEE]);
    expect(tip(state)).toEqual({
      t: 'pair',
      mother: 1,
      father: 2,
      dex: dexOf('pikachu'),
      move: WISH,
      holder: null,
    });
    const placed = follow(state);
    expect(placed.places).toEqual([1, 2, null]);
    expect(tip(placed)).toEqual({ t: 'ready' });
    expect(follow(placed).week).toBe(2);
  });

  it('does not mind who sits left', () => {
    const state = running(FAMILY, [EEVEE], { places: [2, 1, null] });
    expect(tip(state)).toEqual({ t: 'ready' });
  });

  it('gives the Everstone when the nature must be right, or the client likes it', () => {
    const big = order('pikachu', ['wish'], { no: 0, kind: 3, nature: 7 });
    const state = running(FAMILY, [big]);
    expect(tip(state)).toMatchObject({ t: 'pair', move: null, holder: 2 });
    expect(follow(state).items.everstone).toBe(2);
    const wish = running(FAMILY, [order('pikachu', ['wish'], { nature: 7 })]);
    expect(tip(wish)).toMatchObject({ holder: 2 });
    expect(tip(follow(wish))).toEqual({ t: 'ready' });
  });

  it('changes the seats of whoever is in the nest already', () => {
    for (const places of [
      [3, 1, null],
      [2, 3, null],
      [3, 2, null],
      [1, 3, null],
      [2, null, null],
    ] as const) {
      const after = follow(running(FAMILY, [EEVEE], { places }));
      expect(new Set(after.places.slice(0, 2))).toEqual(new Set([1, 2]));
    }
  });

  it('says what to teach, and takes the pupil out of the nest', () => {
    const pupils = [FAMILY[0], { ...FAMILY[1], moves: [] }, FAMILY[2]];
    const state = running(pupils, [{ ...EEVEE, due: 13 }], { places: [1, 2, null] });
    expect(tip(state)).toEqual({ t: 'train', id: 2, move: WISH });
    const learning = follow(state);
    expect(learning.train).toEqual([2, WISH]);
    expect(learning.places).toEqual([1, null, null]);
    expect(tip(learning)).toEqual({ t: 'ready' });
  });

  it('empties a nest that would break a promise', () => {
    // The son with Wish hatches this week. One more egg would take the last free room, and then his
    // own child with Eevee could not be laid any more.
    const crowd = Array.from({ length: 15 }, (_, i) => animal('tauros', 'm', [], { id: 20 + i }));
    const egg = { ...animal('pikachu', 'm', ['wish'], { id: 9, gen: 1 }), left: 1, sure: true };
    const state = running([...FAMILY, ...crowd], [{ ...EEVEE, due: 5 }], {
      eggs: [egg],
      places: [1, 2, null],
      nextId: 60,
    });
    expect(tip(state)).toEqual({ t: 'clear', places: [0, 1] });
    const after = follow(state);
    expect(after.places).toEqual([null, null, null]);
    expect(tip(after)).toEqual({ t: 'idle' });
    expect(actionsOf(after, tip(after))).toEqual([]);
  });

  it('never asks to empty a nest in which nobody is', () => {
    // A lesson that is over, as an older save can have it: the pair waits for it for ever.
    const pupils = [FAMILY[0], { ...FAMILY[1], moves: [] }, FAMILY[2]];
    const asked = order('pikachu', ['wish'], { due: 3 });
    const waiting = running(pupils, [asked]);
    const rows = [[[0, 1], null]] as const;
    const state = { ...waiting, stable: FAMILY, week: 2, note: { ...waiting.note!, rows } };
    expect(breaks(state, { t: 'endWeek' }, DATA)).toEqual([1]);
    expect(tip(state)).toEqual({ t: 'idle' });
  });

  it('is honest when nothing is certain', () => {
    expect(tip(running(FAMILY, []))).toEqual({ t: 'free' });
  });

  it('only delivers and finishes on the closing day', () => {
    const closing = running(FAMILY, [], { phase: 'closing', week: 13 });
    expect(tip(closing)).toEqual({ t: 'ready' });
    expect(follow(closing)).toMatchObject({ phase: 'end', closed: true });
  });
});
