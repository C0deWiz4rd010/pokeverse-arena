import { randomSeed, startRun } from './rift-run';
import { CLEARED, walkTo } from './walk.testing';

describe('RiftRun', () => {
  it('is the same run for the same seed, and another one without', () => {
    expect(startRun('a').map).toEqual(startRun('a').map);
    expect(randomSeed()).not.toBe(randomSeed());
    expect(startRun().seed).toMatch(/^[a-z0-9]{6,}$/);
  });

  it('takes one of the 18, and Pikachu for anybody else', () => {
    expect(startRun('a', 473).state().species).toBe(473);
    expect(startRun('a', 9999).state().species).toBe(25);
    expect(startRun('a').state().species).toBe(25);
  });

  it('says whether something was possible, and asks without doing it', () => {
    const run = startRun('a');
    const before = run.state();
    expect(run.act({ t: 'pick', i: 0 })).toBe(false);
    expect(run.can(CLEARED)).toBe(true);
    expect(run.state()).toBe(before);
    expect(run.act(CLEARED)).toBe(true);
    expect(run.state()).toMatchObject({ phase: 'offer', hp: 50, sparks: 10 });
  });

  it('lays out new cards for a purchase, but not for a heal at the trader', () => {
    const run = startRun('a');
    walkTo(run, 'shop');
    const before = run.offers();
    expect(run.act({ t: 'buy', i: 3 })).toBe(true);
    expect(run.offers()).toBe(before);
    expect(run.act({ t: 'reroll' })).toBe(true);
    expect(run.offers()).not.toBe(before);
  });
});
