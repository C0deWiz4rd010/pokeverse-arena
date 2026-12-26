import { check } from './check';
import { DATA, animal, factsWith, moveId, order } from './hatchery.testing';
import { cheapest } from './solver';
import { fill } from './timetable';
import type { Facts, Plan } from './types';

const stable = [
  animal('pikachu', 'f', [], { id: 1 }),
  animal('togetic', 'm', ['wish'], { id: 2 }),
  animal('eevee', 'f', [], { id: 3 }),
];
const eevee = order('eevee', ['wish']);
const pikachu = order('pikachu', [], { no: 2 });
const facts = factsWith(stable, [eevee, pikachu]);
const planOf = ({ no, dex, moves }: typeof eevee, known: Facts = facts): Plan => ({
  no,
  claim: null,
  steps: cheapest(known, { moves, nature: null }, 8, DATA).get(dex)!.steps,
});
const plans = [planOf(eevee), planOf(pikachu)];

describe('the timetable', () => {
  it('plans a second egg for a certain sex', () => {
    expect(fill(plans.slice(0, 1), [], facts, DATA)).toEqual([
      [[0, 0], null],
      [[0, 0], null],
      [[0, 1], null],
    ]);
  });

  it('puts first what has priority', () => {
    const nest = (priority: number[]) =>
      fill(plans, [], facts, DATA, priority).map(([cell]) => cell?.join());
    expect(nest([0, 1])).toEqual(['0,0', '0,0', '0,1', '1,0']);
    // The egg for the second order is a sibling of unknown sex, which changes nothing.
    expect(nest([1, 0])).toEqual(['1,0', '0,0', '0,0', '0,1']);
  });

  it('leaves the cells of the old note alone and uses the free ones', () => {
    const old = fill(plans.slice(0, 1), [], facts, DATA);
    const both = fill(plans, old, facts, DATA, [1, 0]);
    expect(both.slice(0, 3)).toEqual(old);
    expect(check({ plans, rows: both }, facts, DATA)).toEqual({ ends: [5, 4] });
  });

  it('lets one animal learn while another pair lays, but never one of the pair', () => {
    const known = factsWith(
      [...stable.slice(0, 1), { ...stable[1]!, moves: [] }, stable[2]!],
      [eevee, pikachu],
    );
    const own = [planOf(eevee, known), planOf(pikachu, known)];
    expect(own[0]!.steps.map(({ t }) => t)).toEqual(['train', 'breed', 'breed']);
    const rows = fill(own, [], known, DATA, [0, 1]);
    // Togetic learns in week 1, so it cannot lay with Pikachu for the other order.
    expect(rows[0]).toEqual([null, [0, 0]]);
    expect(check({ plans: own, rows }, known, DATA)).toHaveProperty('ends');
  });

  it('learns once for two orders', () => {
    const known = factsWith([stable[0]!, { ...stable[1]!, moves: [] }], [eevee, pikachu]);
    const wants = [moveId('wish')];
    const { steps } = cheapest(known, { moves: wants, nature: null }, 8, DATA).get(25)!;
    const twice: Plan[] = [
      { no: 1, claim: null, steps },
      { no: 2, claim: null, steps },
    ];
    const trained = fill(twice, [], known, DATA).filter(([, train]) => train);
    expect(trained).toHaveLength(1);
  });

  it('has nothing to do for an animal that is there', () => {
    expect(fill([{ no: 1, claim: 1, steps: [] }], [], facts, DATA)).toEqual([]);
  });

  it('gives up on a step that never gets ready', () => {
    const plan: Plan = { no: 1, claim: null, steps: [{ t: 'train', who: { own: 99 }, move: 1 }] };
    expect(fill([plan], [], facts, DATA).every(([a, b]) => !a && !b)).toBe(true);
  });
});
