import { describe, expect, it } from 'vitest';
import { AttemptCounter, SeededRng, attemptSeed, dailySeed, streamRng, streamSeed } from './rng';

describe('attempt seeds', () => {
  it('combine the run salt, the match id and the attempt', () => {
    expect(attemptSeed('gym-fire', 0)).toBe('gym-fire#0');
    expect(attemptSeed('gym-fire', 2, 'run-7')).toBe('run-7:gym-fire#2');
    expect(attemptSeed('final', 1.7, '')).toBe('final#1');
    expect(attemptSeed('final', -3)).toBe('final#0');
  });

  it('give every retry of the same match fresh luck, reproducibly', () => {
    const counter = new AttemptCounter();
    const first = counter.nextSeed('gym-water', 'run');
    const retry = counter.nextSeed('gym-water', 'run');
    expect(first).not.toBe(retry);
    expect(new SeededRng(first).next()).not.toBe(new SeededRng(retry).next());
    expect(counter.next('other')).toBe(0);
    counter.reset();
    expect(counter.nextSeed('gym-water', 'run')).toBe(first);
  });
});

describe('SeededRng', () => {
  it('is deterministic for the same numeric seed', () => {
    const a = new SeededRng(12345);
    const b = new SeededRng(12345);
    const seqA = Array.from({ length: 5 }, () => a.next());
    const seqB = Array.from({ length: 5 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('is deterministic for the same string seed', () => {
    const a = new SeededRng('pikachu');
    const b = new SeededRng('pikachu');
    expect(a.int(1, 100)).toBe(b.int(1, 100));
  });

  it('produces different sequences for different seeds', () => {
    const a = new SeededRng(1);
    const b = new SeededRng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it('stays within bounds for int()', () => {
    const rng = new SeededRng('bounds');
    for (let i = 0; i < 1000; i++) {
      const value = rng.int(3, 7);
      expect(value).toBeGreaterThanOrEqual(3);
      expect(value).toBeLessThanOrEqual(7);
    }
  });

  it('shuffle keeps the same elements', () => {
    const rng = new SeededRng('shuffle');
    const input = [1, 2, 3, 4, 5];
    const output = rng.shuffle(input);
    expect(output).toHaveLength(5);
    expect([...output].sort()).toEqual(input);
  });

  it('dailySeed is stable within a day', () => {
    expect(dailySeed('x')).toBe(dailySeed('x'));
  });
});

describe('SeededRng snapshot', () => {
  it('continues the same sequence after restore', () => {
    for (const seed of [0, 12345, 0xffffffff, 'daily-2026-12-23']) {
      const rng = new SeededRng(seed);
      for (let i = 0; i < 20; i++) {
        const copy = SeededRng.restore(rng.snapshot);
        expect(copy.next()).toBe(rng.next());
        expect(copy.snapshot).toBe(rng.snapshot);
      }
    }
  });
});

describe('derived streams', () => {
  it('start anew for every purpose and round, and repeat themselves', () => {
    expect(streamSeed('safari:2027-01-15', 'meet', 7)).toBe('safari:2027-01-15:meet:7');
    const first = (stream: string, round: number | string) =>
      streamRng('run', stream, round).next();
    expect(first('throw', '7.1')).toBe(new SeededRng('run:throw:7.1').next());
    expect(first('meet', 7)).toBe(first('meet', 7));
    const draws = [first('meet', 7), first('meet', 8), first('risk', 7), first('throw', '7.1')];
    expect(new Set(draws).size).toBe(draws.length);
  });

  it('are even over many seeds, also from one round to the next', () => {
    const SEEDS = 1000;
    const CLASSES = 20;
    // 19 degrees of freedom: chance alone passes 60 about once in 250,000 times.
    const chi2 = (values: readonly number[]) => {
      const counts = new Array<number>(CLASSES).fill(0);
      for (const value of values) counts[Math.floor(value * CLASSES)]!++;
      const mean = values.length / CLASSES;
      return counts.reduce((sum, n) => sum + (n - mean) ** 2 / mean, 0);
    };
    const seeds = Array.from({ length: SEEDS }, (_, i) => `safari:free:${i.toString(36)}`);
    for (const stream of ['meet', 'risk', 'throw']) {
      for (let round = 0; round < 10; round++) {
        const now = seeds.map((seed) => streamRng(seed, stream, round).next());
        const next = seeds.map((seed) => streamRng(seed, stream, round + 1).next());
        expect(chi2(now), `${stream} ${round}`).toBeLessThan(60);
        // The step to the next round says nothing about it.
        expect(chi2(now.map((value, i) => (next[i]! - value + 1) % 1))).toBeLessThan(60);
      }
    }
  });
});
