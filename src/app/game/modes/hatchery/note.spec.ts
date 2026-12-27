import { DATA, FAMILY, animal, dexOf, factsWith, moveId, order, running } from './hatchery.testing';
import {
  bind,
  certainOf,
  factsOf,
  insert,
  orderState,
  promisedOf,
  prove,
  proveAll,
  proven,
  renew,
  restored,
  withoutKnown,
  type Laid,
} from './note';
import { reduce } from './reduce';
import { startHatchery } from './start';
import type { Egg, HatcheryState, Note, Step } from './types';

const EEVEE = order('eevee', ['wish']);
const PIKACHU = order('pikachu', [], { no: 2 });
const facts = factsWith(FAMILY, [EEVEE, PIKACHU]);
const noteOf = (orders = [EEVEE, PIKACHU]): Note =>
  proveAll(orders, factsWith(FAMILY, orders), DATA)!.note;
const nos = (note: Note | null) => [...certainOf({ note })].sort();

/** An egg of Pikachu 1 and Togetic 2. */
const egg = (id: number, sex: 'f' | 'm', over: Partial<Egg> = {}): Egg => ({
  ...animal('pikachu', sex, ['wish'], { id, gen: 1, from: [dexOf('pikachu'), dexOf('togetic')] }),
  left: 1,
  sure: false,
  ...over,
});
const laid = (one: Egg, over: Partial<Laid> = {}): Laid => ({
  egg: one,
  mother: 1,
  father: 2,
  holder: 0,
  ...over,
});

describe('what may be known', () => {
  it('has animals and eggs, but not the natures of eggs and of whoever is hidden', () => {
    const state = running(FAMILY, [], { eggs: [egg(9, 'f', { nature: 4 })] });
    const natures = (hidden?: Set<number>) =>
      factsOf(state, hidden).animals.map(({ nature }) => nature);
    expect(natures()).toEqual([0, 7, 0, -1]);
    expect(natures(new Set([2]))).toEqual([0, -1, 0, -1]);
  });

  it('is in the order of the numbers, whoever was bought first', () => {
    const state = running([FAMILY[2], FAMILY[0], FAMILY[1]], []);
    expect(factsOf(state).animals.map(({ id }) => id)).toEqual([1, 2, 3]);
  });
});

describe('proving', () => {
  it('finds one timetable for all orders', () => {
    const proof = proveAll([EEVEE, PIKACHU], facts, DATA)!;
    expect(nos(proof.note)).toEqual([1, 2]);
    expect(proof.ends).toHaveLength(2);
  });

  it('takes an animal that is there, but only for one order', () => {
    const ready = animal('pikachu', 'f', ['wish'], { id: 8, gen: 1 });
    const both = [order('pikachu', ['wish']), PIKACHU];
    const known = factsWith([...FAMILY, ready], both);
    const { note } = proveAll(both, known, DATA)!;
    expect([...promisedOf(note)]).toEqual([8]);
    expect(note.plans.filter(({ steps }) => steps.length)).toHaveLength(1);
  });

  it('breeds another one when the animal that is there is needed as a parent', () => {
    // Pikachu 8 could be delivered now, but only he brings Wish to Eevee in time.
    const son = animal('pikachu', 'm', ['wish'], { id: 8, gen: 1 });
    const daughter = { ...PIKACHU, due: 6 };
    const asked = [{ ...EEVEE, due: 4 }, daughter];
    const known = factsWith([...FAMILY, son], asked);
    const proof = proveAll(asked, known, DATA)!;
    expect(nos(proof.note)).toEqual([1, 2]);
    expect(proof.note.plans.every(({ claim }) => claim === null)).toBe(true);
  });

  it('has nothing for an order that is due now or impossible', () => {
    expect(proveAll([{ ...EEVEE, due: 1 }], factsWith(FAMILY, [{ ...EEVEE, due: 1 }]), DATA)).toBe(
      null,
    );
    const never = order('eevee', ['fake-tears']);
    expect(proveAll([never], factsWith(FAMILY, [never]), DATA)).toBeNull();
  });

  it('puts a new plan into the free cells of the old note', () => {
    const old = proveAll([EEVEE], facts, DATA)!.note;
    const plan = proveAll([PIKACHU], facts, DATA)!.note.plans[0]!;
    const { note } = insert(old, plan, facts, DATA)!;
    expect(note.plans).toEqual([...old.plans, plan]);
    expect(note.rows.slice(0, old.rows.length)).toEqual(old.rows);
  });
});

describe('renewing', () => {
  it('keeps the part that is still true', () => {
    // Togetic has left, so nobody brings Wish any more.
    const rest = factsWith(
      [FAMILY[0], animal('meowth', 'm', [], { id: 7 }), animal('plusle', 'm', [], { id: 6 })],
      [EEVEE, PIKACHU],
    );
    expect(nos(renew([noteOf()], rest, DATA))).toEqual([2]);
  });

  it('never exchanges an order for another one', () => {
    // One week is left: either the line of the old note, or another one that is worth more.
    const one = [
      order('pikachu', [], { due: 2 }),
      order('pikachu', ['wish'], { no: 0, kind: 3, nature: 7, due: 2 }),
    ];
    const known = factsWith(FAMILY.slice(0, 2), one);
    const old = proveAll(one.slice(0, 1), known, DATA)!.note;
    expect(nos(renew([], known, DATA))).toEqual([0]);
    expect(nos(renew([old], known, DATA))).toEqual([1]);
  });

  it('drops orders that are gone, and is null without any', () => {
    expect(nos(renew([noteOf()], { ...facts, orders: [PIKACHU] }, DATA))).toEqual([2]);
    expect(renew([noteOf()], { ...facts, orders: [] }, DATA)).toBeNull();
    expect(renew([null], { ...facts, animals: [] }, DATA)).toBeNull();
  });
});

describe('binding what happened to the note', () => {
  const only = noteOf([EEVEE]);
  const stepsOf = (note: Note): readonly Step[] => note.plans[0]!.steps;
  const filled = (one: Laid) => bind(only, [one]).filter((note) => stepsOf(note).length < 2);

  it('puts the right egg of the right two animals into its step', () => {
    const [note] = filled(laid(egg(9, 'm')));
    expect(stepsOf(note!)).toEqual([expect.objectContaining({ father: { own: 9 } })]);
    expect(note!.rows[0]).toEqual([null, null]);
    const later = factsWith([...FAMILY, egg(9, 'm')], [EEVEE], { week: 2 });
    expect(
      prove(
        {
          ...note!,
          rows: [
            [null, null],
            [[0, 0], null],
          ],
        },
        later,
        DATA,
      ),
    ).not.toBeNull();
  });

  it('does not take the wrong sex, line or parents of the same lines', () => {
    expect(filled(laid(egg(9, 'f')))).toEqual([]);
    expect(filled(laid(egg(9, 'm'), { father: 5 }))).toEqual([]);
    expect(filled(laid(egg(9, 'm'), { mother: 5 }))).toEqual([]);
    expect(filled(laid({ ...egg(9, 'm'), dex: dexOf('togetic') }))).toEqual([]);
  });

  it('wants the holder of the Everstone that the step names', () => {
    const big = order('pikachu', ['wish'], { kind: 3, nature: 7 });
    const { note } = proveAll([big], factsWith(FAMILY, [big]), DATA)!;
    const claims = (holder: 0 | 1 | 2) =>
      bind(note, [laid(egg(9, 'f'), { holder })]).map(({ plans }) => plans[0]!.claim);
    expect(claims(2)).toEqual([9, null]);
    expect(claims(1)).toEqual([null]);
  });

  it('tries every step an egg could fill, and none', () => {
    const both = noteOf([order('pikachu', ['wish']), PIKACHU]);
    const claims = bind(both, [laid(egg(9, 'f'))]).map(({ plans }) =>
      plans.map(({ claim }) => claim),
    );
    expect(claims).toHaveLength(3);
    expect(claims).toEqual(
      expect.arrayContaining([
        [9, null],
        [null, 9],
        [null, null],
      ]),
    );
  });

  it('is a week shorter afterwards', () => {
    expect(bind(only, [])).toEqual([{ ...only, rows: only.rows.slice(1) }]);
  });

  it('is nothing without a note', () => {
    expect(bind(null, [laid(egg(9, 'm'))])).toEqual([]);
  });
});

describe('a lesson that is over', () => {
  const WISH = moveId('wish');
  const pupils = [FAMILY[0], { ...FAMILY[1], moves: [] }, FAMILY[2]];
  const lessons = (note: Note) =>
    note.plans.flatMap(({ steps }) => steps).filter(({ t }) => t === 'train').length;

  it('is dropped from every plan that waited for it', () => {
    const asked = [EEVEE, order('pikachu', ['wish'], { no: 2 })];
    const { note } = proveAll(asked, factsWith(pupils, asked), DATA)!;
    expect(lessons(note)).toBe(2);
    expect(withoutKnown(note, factsWith(pupils, asked))).toBe(note);
    const now = factsWith(FAMILY, asked);
    const after = withoutKnown(note, now);
    expect(lessons(after)).toBe(0);
    expect(after.rows).toHaveLength(note.rows.length);
    expect(prove(after, now, DATA)).not.toBeNull();
  });

  // The other plan taught it the second move first.
  it('is also found behind another lesson, which still has to come', () => {
    const [first, second] = [moveId('fake-tears'), WISH];
    const note: Note = {
      plans: [
        {
          no: 1,
          claim: null,
          steps: [
            { t: 'train', who: { own: 2 }, move: first },
            { t: 'train', who: { step: 0 }, move: second },
            {
              t: 'breed',
              mother: { own: 1 },
              father: { step: 1 },
              dex: dexOf('pikachu'),
              sex: null,
              holder: 0,
            },
          ],
        },
      ],
      rows: [
        [null, [0, 0]],
        [null, [0, 1]],
        [[0, 2], null],
      ],
    };
    expect(withoutKnown(note, factsWith(FAMILY, [EEVEE]))).toEqual({
      plans: [
        {
          no: 1,
          claim: null,
          steps: [
            { t: 'train', who: { own: 2 }, move: first },
            expect.objectContaining({ mother: { own: 1 }, father: { step: 0 } }),
          ],
        },
      ],
      rows: [
        [null, [0, 0]],
        [null, null],
        [[0, 1], null],
      ],
    });
  });

  it('is not looked for without an end in a damaged note', () => {
    const steps: Step[] = [
      { t: 'train', who: { step: 1 }, move: WISH },
      { t: 'train', who: { step: 0 }, move: WISH },
      { t: 'train', who: { step: 7 }, move: WISH },
    ];
    const note: Note = { plans: [{ no: 1, claim: null, steps }], rows: [] };
    expect(withoutKnown(note, facts)).toBe(note);
  });

  it('is taken out of an older save, and the order stays certain', () => {
    const waiting = running(pupils, [EEVEE]);
    expect(lessons(waiting.note!)).toBe(1);
    const old: HatcheryState = { ...waiting, stable: FAMILY };
    expect(prove(old.note!, factsOf(old), DATA)).not.toBeNull();
    for (const loaded of [proven(old, DATA), restored(old, DATA)]) {
      expect(lessons(loaded.note!)).toBe(0);
      expect(nos(loaded.note)).toEqual([1]);
      expect(proven(loaded, DATA)).toBe(loaded);
    }
  });
});

describe('the state of an order', () => {
  const stateOf = (over: Partial<HatcheryState>, due = 13, kind = EEVEE.kind) => {
    const asked = { ...EEVEE, due, kind };
    return orderState(running(FAMILY, [asked], over), 1, DATA);
  };

  it('is certain on the note, and with luck when the right sex must come first', () => {
    // Five weeks for sure, four with luck, three with the incubator too, two never.
    expect([6, 5, 4, 3].map((due) => stateOf({}, due))).toEqual([
      'certain',
      'luck',
      'luck',
      'none',
    ]);
  });

  it('stays none, whatever is sold, delivered and bought but an animal', () => {
    // Eevee hatches in three weeks, with the incubator in two. A delivery brings the money for it.
    const ready = animal('pikachu', 'f', [], { id: 8, gen: 1 });
    const pair = [animal('eevee', 'f', [], { id: 1 }), animal('eevee', 'm', [], { id: 2 })];
    const child = (due: number) => order('eevee', [], { due });
    const other = order('pikachu', [], { no: 2, due: 6 });
    const start = (due: number) =>
      running([...pair, ready], [child(due), other], { week: 5, money: 200, places: [1, 2, null] });
    expect([8, 7, 6].map((due) => orderState(start(due), 1, DATA))).toEqual([
      'certain',
      'luck',
      'none',
    ]);
    const seed = 'hatchery:free:1';
    const later = [
      { t: 'deliver', no: 2, id: 8 },
      { t: 'upgrade', what: 'incubator' },
      { t: 'endWeek' },
      { t: 'endWeek' },
    ] as const;
    const next = later.reduce((now, action) => reduce(now, action, seed, DATA), start(7));
    expect(next).toMatchObject({ week: 7, owned: { incubator: true } });
    const born = next.stable.find(({ gen, dex }) => gen > 0 && dex === dexOf('eevee'))!;
    expect(reduce(next, { t: 'deliver', no: 1, id: born.id }, seed, DATA).delivered).toHaveLength(
      2,
    );
  });

  it('is luck when an egg may have the nature of the big order', () => {
    const child = { ...egg(9, 'f'), nature: 1 };
    const big = order('pikachu', ['wish'], { kind: 3, nature: 5, due: 3 });
    const state = running([FAMILY[2]], [big], { eggs: [child] });
    expect(orderState(state, 1, DATA)).toBe('luck');
    const { left: _left, sure: _sure, ...hatched } = child;
    // Now everybody sees that it has another one.
    expect(orderState(running([FAMILY[2], hatched], [big]), 1, DATA)).toBe('none');
  });

  it('is none for an order nobody gave', () => {
    expect(orderState(running(FAMILY, []), 5, DATA)).toBe('none');
  });
});

describe('a note from the save', () => {
  const state = running(FAMILY, [EEVEE, PIKACHU]);

  it('stays the same object when it is true', () => {
    expect(proven(state, DATA)).toBe(state);
    const empty = running([FAMILY[0]], [EEVEE]);
    expect(proven(empty, DATA)).toBe(empty);
  });

  it('is searched again when it proves nothing, or is missing', () => {
    const wrong: Note = { ...state.note!, rows: [] };
    expect(nos(proven({ ...state, note: wrong }, DATA).note)).toEqual([1, 2]);
    expect(nos(proven({ ...state, note: null }, DATA).note)).toEqual([1, 2]);
  });

  it('that is true but has lost plans is searched again when it is loaded', () => {
    const { plans, rows } = noteOf([PIKACHU]);
    for (const note of [
      { plans: [], rows: [] },
      { plans, rows },
    ]) {
      const lost = { ...state, note };
      expect(proven(lost, DATA)).toBe(lost);
      expect(nos(restored(lost, DATA).note)).toEqual([1, 2]);
    }
    expect(nos(restored({ ...state, note: null }, DATA).note)).toEqual([1, 2]);
  });

  it('is loaded as the same object when nothing more can be proven', () => {
    expect(restored(state, DATA)).toBe(state);
    const partly = running(FAMILY, [{ ...EEVEE, due: 4 }, PIKACHU]);
    expect(nos(partly.note)).toEqual([2]);
    expect(restored(partly, DATA)).toBe(partly);
  });

  it('of a run that waits for the choice is searched with the animals on offer', () => {
    const start = startHatchery('hatchery:free:1', { weeks: 12 }, DATA);
    expect(restored(start, DATA)).toBe(start);
    expect(nos(restored({ ...start, note: { plans: [], rows: [] } }, DATA).note)).toEqual([0]);
  });
});
