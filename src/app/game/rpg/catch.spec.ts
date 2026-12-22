import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { MAX_SHAKES, attemptCatch, catchChance, rollCatch } from './catch';

describe('catchChance', () => {
  it('rises as HP drops', () => {
    const full = catchChance(120, 1, 'none', 'poke-ball');
    const low = catchChance(120, 0.05, 'none', 'poke-ball');
    expect(low).toBeGreaterThan(full);
  });

  it('rewards status and better balls', () => {
    const base = catchChance(120, 0.5, 'none', 'poke-ball');
    expect(catchChance(120, 0.5, 'sleep', 'poke-ball')).toBeGreaterThan(base);
    expect(catchChance(120, 0.5, 'none', 'ultra-ball')).toBeGreaterThan(base);
  });

  it('clamps to a sane range', () => {
    expect(catchChance(255, 0.01, 'sleep', 'ultra-ball')).toBeLessThanOrEqual(0.98);
    expect(catchChance(1, 1, 'none', 'poke-ball')).toBeGreaterThanOrEqual(0.02);
  });

  it('is deterministic for a seed', () => {
    const a = attemptCatch(120, 0.3, 'none', 'great-ball', new SeededRng('c'));
    const b = attemptCatch(120, 0.3, 'none', 'great-ball', new SeededRng('c'));
    expect(a).toBe(b);
  });
});

describe('rollCatch', () => {
  const fixed = (value: number) => ({ next: () => value }) as SeededRng;
  const chance = catchChance(120, 0.5, 'none', 'poke-ball');

  it('wobbles fully on a catch and agrees with attemptCatch', () => {
    const roll = rollCatch(120, 0.5, 'none', 'poke-ball', fixed(chance - 0.01));
    expect(roll).toEqual({ caught: true, shakes: MAX_SHAKES });
    expect(attemptCatch(120, 0.5, 'none', 'poke-ball', fixed(chance - 0.01))).toBe(true);
  });

  it('wobbles more the closer a miss was', () => {
    const shakes = [chance + 0.001, chance + (1 - chance) * 0.4, chance + (1 - chance) * 0.6, 0.999].map(
      (v) => rollCatch(120, 0.5, 'none', 'poke-ball', fixed(v)),
    );
    expect(shakes.every((r) => !r.caught)).toBe(true);
    expect(shakes.map((r) => r.shakes)).toEqual([3, 2, 1, 0]);
  });
});
