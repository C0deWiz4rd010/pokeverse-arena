import { ROOM, check, type Refusal } from './check';
import { DATA, FAMILY, animal, dexOf, factsWith, moveId, order } from './hatchery.testing';
import type { Cell, Facts, Note, Order, Plan, Ref, Step } from './types';

const own = (id: number): Ref => ({ own: id });
const child = (step: number): Ref => ({ step });
type Breed = Extract<Step, { t: 'breed' }>;
const breed = (
  mother: Ref,
  father: Ref,
  line: string,
  sex: Breed['sex'] = null,
  holder: Breed['holder'] = 0,
): Breed => ({ t: 'breed', mother, father, dex: dexOf(line), sex, holder });
const train = (who: Ref, move: string): Step => ({ t: 'train', who, move: moveId(move) });

type Row = Note['rows'][number];
const row = (nest: Cell, trained: Cell = null): Row => [nest, trained];
/** The timetable of a single plan: numbers of its steps, null = nothing. */
const rowsOf = (nest: readonly (number | null)[], trained: readonly (number | null)[] = []) =>
  Array.from({ length: Math.max(nest.length, trained.length) }, (_, i) => {
    const cell = (step: number | null | undefined): Cell => (step == null ? null : [0, step]);
    return row(cell(nest[i]), cell(trained[i]));
  });

/** Pikachu ♀ 1 and Togetic ♂ 2 with Wish make a Pikachu ♂, and he and Eevee ♀ 3 an Eevee. */
const STABLE = FAMILY;
const EEVEE = order('eevee', ['wish']);
const STEPS: readonly Step[] = [
  breed(own(1), own(2), 'pikachu', 'm'),
  breed(own(3), child(0), 'eevee'),
];
const NOTE: Note = { plans: [{ no: 1, claim: null, steps: STEPS }], rows: rowsOf([0, 0, 1]) };
const FACTS = factsWith(STABLE, [EEVEE]);

const verdict = (note: Note, facts: Facts = FACTS) => check(note, facts, DATA);
const plan = (steps: readonly Step[], over: Partial<Plan> = {}): Plan => ({
  no: 1,
  claim: null,
  steps,
  ...over,
});
const claim = (id: number, no = 1): Plan => plan([], { no, claim: id });

describe('a good note', () => {
  it('counts two eggs for a certain sex, and the weeks until the child is there', () => {
    expect(verdict(NOTE)).toEqual({ ends: [5] });
  });

  it('is in time to the week', () => {
    expect(verdict(NOTE, factsWith(STABLE, [{ ...EEVEE, due: 6 }]))).toEqual({ ends: [5] });
  });

  it('needs one egg when the pair has laid the other sex before', () => {
    const facts = factsWith(STABLE, [EEVEE], { pairs: [[2, 1, 'f']] });
    const note = { ...NOTE, rows: rowsOf([0, 1]) };
    expect(verdict(note, facts)).toEqual({ ends: [4] });
  });

  it('is faster with the incubator', () => {
    expect(verdict(NOTE, factsWith(STABLE, [EEVEE], { incubator: true }))).toEqual({ ends: [4] });
  });

  it('lets an animal learn first, also while the nest is in use', () => {
    const stable = [STABLE[0]!, { ...STABLE[1]!, moves: [] }, STABLE[2]!];
    const steps = [
      train(own(2), 'wish'),
      breed(own(1), child(0), 'pikachu', 'm'),
      breed(own(3), child(1), 'eevee'),
    ];
    const note = { plans: [plan(steps)], rows: rowsOf([null, 1, 1, 2], [0]) };
    expect(verdict(note, factsWith(stable, [EEVEE]))).toEqual({ ends: [6] });
  });

  it('gives the nature with the Everstone', () => {
    const big = order('pikachu', ['wish'], { kind: 3, nature: 7 });
    const note = { plans: [plan([breed(own(1), own(2), 'pikachu', null, 2)])], rows: rowsOf([0]) };
    expect(verdict(note, factsWith(STABLE, [big]))).toEqual({ ends: [1] });
  });

  it('may end with an animal or an egg that is there', () => {
    const ready = animal('eevee', 'm', ['wish'], { id: 8, gen: 1 });
    const note = { plans: [claim(8)], rows: [] };
    expect(verdict(note, factsWith([ready], [EEVEE]))).toEqual({ ends: [0] });
    const egg = { ...ready, left: 2, sure: false };
    expect(verdict(note, factsWith([egg], [EEVEE]))).toEqual({ ends: [2] });
  });

  it('proves nothing without plans', () => {
    expect(verdict({ plans: [], rows: [] })).toEqual({ ends: [] });
  });

  it('breeds a child of unknown sex only with a Ditto', () => {
    const steps = [breed(own(1), own(2), 'pikachu'), breed(child(0), own(4), 'pikachu')];
    const note = { plans: [plan(steps)], rows: rowsOf([0, 1]) };
    const orders = [order('pikachu', ['wish'])];
    const ditto = animal('ditto', 'n', [], { id: 4 });
    expect(verdict(note, factsWith([...STABLE, ditto], orders))).toEqual({ ends: [2] });
    const other = animal('togetic', 'm', [], { id: 4 });
    expect(verdict(note, factsWith([...STABLE, other], orders))).toEqual({ why: 'luck' });
  });

  it('has room again when a delivered animal has left', () => {
    const ready = animal('pikachu', 'm', [], { id: 8, gen: 1 });
    const orders = [EEVEE, order('pikachu', [], { no: 2 })];
    const crowd = Array.from({ length: ROOM - 5 }, () => animal('tauros', 'm', [], {}));
    const facts = factsWith([...STABLE, ready, ...crowd], orders, { pairs: [[1, 2, 'f']] });
    const note = { ...NOTE, rows: rowsOf([0, null, 1]) };
    expect(verdict(note, facts)).toEqual({ why: 'full' });
    expect(verdict({ ...note, plans: [...note.plans, claim(8, 2)] }, facts)).toEqual({
      ends: [5, 0],
    });
  });
});

describe('a wrong note', () => {
  const steps = (...own: Step[]): Note => ({ ...NOTE, plans: [plan(own)] });
  const [first, last] = STEPS as [Breed, Breed];
  const wanting = (over: Partial<Order>) => factsWith(STABLE, [{ ...EEVEE, ...over }]);
  const crowd = Array.from({ length: ROOM - 3 }, () => animal('tauros', 'm'));
  // Togetic should learn for the first order and lay with Pikachu for the second one.
  const untrained = factsWith(
    [STABLE[0]!, { ...STABLE[1]!, moves: [] }],
    [order('pikachu', ['wish']), order('pikachu', [], { no: 2 })],
  );
  const TWICE: Note = {
    plans: [
      plan([train(own(2), 'wish'), breed(own(1), child(0), 'pikachu')]),
      plan([breed(own(1), own(2), 'pikachu')], { no: 2 }),
    ],
    rows: [row([1, 0], [0, 0]), row([0, 1])],
  };

  it.each<[string, Refusal, Note, Facts?]>([
    ['a pair that does not fit', 'no fit', steps({ ...first, mother: own(3) }, last)],
    [
      'mother and father swapped',
      'swapped',
      steps({ ...first, mother: own(2), father: own(1) }, last),
    ],
    ['another line than the mother', 'line', steps({ ...first, dex: dexOf('togetic') }, last)],
    [
      'a child without the wanted move',
      'unmet',
      NOTE,
      wanting({ moves: [moveId('wish'), moveId('yawn')] }),
    ],
    [
      'a move the animal cannot learn',
      'untrainable',
      {
        ...steps(train(own(1), 'wish'), breed(own(1), own(2), 'pikachu')),
        rows: rowsOf([null, 1], [0]),
      },
    ],
    [
      'a move that does not exist',
      'untrainable',
      {
        ...steps({ t: 'train', who: own(1), move: 999_999 }, breed(own(1), own(2), 'pikachu')),
        rows: rowsOf([null, 1], [0]),
      },
    ],
    [
      'a nature without the Everstone',
      'unmet',
      { plans: [plan([breed(own(1), own(2), 'pikachu')])], rows: rowsOf([0]) },
      factsWith(STABLE, [order('pikachu', ['wish'], { kind: 3, nature: 7 })]),
    ],
    [
      'the Everstone with the other parent',
      'unmet',
      { plans: [plan([breed(own(1), own(2), 'pikachu', null, 1)])], rows: rowsOf([0]) },
      factsWith(STABLE, [order('pikachu', ['wish'], { kind: 3, nature: 7 })]),
    ],
    ['the last step cut off', 'unmet', { ...steps(first), rows: rowsOf([0, 0]) }],
    ['no steps at all', 'broken', { plans: [plan([])], rows: [] }],
    ['a cell of a step that is not there', 'broken', { ...NOTE, rows: rowsOf([0, 0, 2]) }],
    ['a training cell with a pair', 'broken', { ...NOTE, rows: rowsOf([0, 0, 1], [1]) }],
    [
      'a parent that is its own child',
      'broken',
      steps(first, { ...last, father: child(1) } as Step),
    ],
    ['a claimed animal that is not the ordered one', 'unmet', { plans: [claim(3)], rows: [] }],
    ['a claimed animal that is gone', 'gone', { plans: [claim(99)], rows: [] }],
    [
      'an animal claimed twice',
      'gone',
      { plans: [claim(8), claim(8, 2)], rows: [] },
      factsWith(
        [animal('eevee', 'f', ['wish'], { id: 8, gen: 1 })],
        [EEVEE, { ...EEVEE, no: 2, moves: [] }],
      ),
    ],
    [
      'a parent that is not born yet',
      'absent',
      { ...NOTE, rows: rowsOf([0, 1]) },
      factsWith([{ ...STABLE[0]!, left: 1, sure: true }, STABLE[1]!, STABLE[2]!], [EEVEE]),
    ],
    [
      // Animal 4 had the highest number, and the first child in the replay is a Pikachu ♂ too.
      'a parent that has left, while another plan bears a child',
      'absent',
      {
        plans: [plan(STEPS), plan([breed(own(1), own(4), 'pikachu')], { no: 2 })],
        rows: [row([0, 0]), row([1, 0]), row([0, 1])],
      },
      factsWith(STABLE, [EEVEE, order('pikachu', [], { no: 2 })], { pairs: [[1, 2, 'f']] }),
    ],
    [
      'a claimed animal that has left, while another plan bears a child',
      'gone',
      { plans: [plan(STEPS), claim(4, 2)], rows: rowsOf([0, 1]) },
      factsWith(STABLE, [EEVEE, order('pikachu', [], { no: 2 })], { pairs: [[1, 2, 'f']] }),
    ],
    ['a sex that needs luck', 'luck', { ...NOTE, rows: rowsOf([0, 1]) }],
    ['a trainee that sits in the nest', 'busy', TWICE, untrained],
    ['a full stable', 'full', NOTE, factsWith([...STABLE, ...crowd], [EEVEE])],
    ['a child that comes too late', 'late', NOTE, wanting({ due: 5 })],
    ['a week too much in the timetable', 'late', NOTE, wanting({ due: 2 })],
    ['a child that never comes', 'unfinished', { ...NOTE, rows: rowsOf([0, 0]) }],
    ['the same order twice', 'order twice', { ...NOTE, plans: [...NOTE.plans, ...NOTE.plans] }],
    ['an order nobody gave', 'unknown order', { ...NOTE, plans: [plan(STEPS, { no: 7 })] }],
  ])('%s: %s', (_, why, note, facts) => {
    expect(verdict(note, facts)).toEqual({ why });
  });
});

describe('the independence of the checker', () => {
  it('imports only the rules, never what it judges', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      readFileSync(path: string, encoding: 'utf8'): string;
    };
    const FOLDER = 'src/app/game/modes/hatchery';
    const importsOf = (name: string) =>
      [...fs.readFileSync(`${FOLDER}/${name}.ts`, 'utf8').matchAll(/from '([^']+)'/g)].map(
        ([, path]) => path!,
      );
    expect(importsOf('check').sort()).toEqual(['./compat', './inherit', './order', './types']);
    // Nor through one of them.
    for (const name of ['compat', 'inherit', 'order'])
      expect(importsOf(name).join()).not.toMatch(/solver|timetable|note|week|draw/);
  });
});
