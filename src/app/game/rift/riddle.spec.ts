import { POKEMON_TYPES, singleEffectiveness } from '../../core/utils/type-chart';
import { riddleOf, type Riddle } from './riddle';

const ROOMS = [2, 7, 12];
const EFFECT = { double: 2, half: 0.5, none: 0 } as const;
const RUNS = Array.from({ length: 1000 }, (_, i) => {
  const seed = `riddle ${i}`;
  return { seed, riddles: ROOMS.map((room) => riddleOf({ room }, seed)) };
});
const ALL: readonly Riddle[] = RUNS.flatMap(({ riddles }) => riddles);

describe('a riddle', () => {
  it('has three different answers and exactly one right one, for 1,000 seeds', () => {
    for (const { seed, riddles } of RUNS) {
      for (const { ask, target, answers, right } of riddles) {
        const question = `${seed}: ${ask} on ${target}, ${answers.join(', ')}`;
        expect(answers, question).toHaveLength(3);
        expect(new Set(answers).size, question).toBe(3);
        const fitting = answers.flatMap((type, i) =>
          singleEffectiveness(type, target) === EFFECT[ask] ? [i] : [],
        );
        expect(fitting, question).toEqual([right]);
      }
    }
  });

  it('about half damage never offers a type without any effect', () => {
    for (const { ask, target, answers } of ALL) {
      if (ask !== 'half') continue;
      for (const type of answers) expect(singleEffectiveness(type, target)).not.toBe(0);
    }
  });

  it('asks each of the three questions once in a run', () => {
    for (const { seed, riddles } of RUNS) {
      expect(new Set(riddles.map(({ ask }) => ask)).size, seed).toBe(3);
    }
  });

  it('is the same for the same room and seed', () => {
    for (const { seed, riddles } of RUNS.slice(0, 50)) {
      expect(ROOMS.map((room) => riddleOf({ room }, seed))).toEqual(riddles);
    }
  });

  it('gives nothing away by its place, and asks about every type', () => {
    for (const place of [0, 1, 2]) {
      const share = ALL.filter(({ right }) => right === place).length / ALL.length;
      expect(share).toBeGreaterThan(0.28);
      expect(share).toBeLessThan(0.39);
    }
    expect(new Set(ALL.map(({ target }) => target)).size).toBe(POKEMON_TYPES.length);
  });
});
