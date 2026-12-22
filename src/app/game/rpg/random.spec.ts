import { describe, expect, it } from 'vitest';
import { drawRng, freshRng } from './random';

describe('rpg randomness', () => {
  it('replays the same draw from the same state and moves on with the next', () => {
    const start = freshRng(7);
    const a = drawRng(start, 'encounter');
    expect(drawRng(start, 'encounter').rng.next()).toBe(a.rng.next());
    expect(drawRng(a.state, 'encounter').rng.next()).not.toBe(drawRng(start, 'encounter').rng.next());
  });

  it('counts each purpose on its own', () => {
    const walked = drawRng(freshRng(7), 'walk').state;
    expect(walked.draws).toEqual({ walk: 1 });
    expect(drawRng(walked, 'encounter').rng.next()).toBe(drawRng(freshRng(7), 'encounter').rng.next());
  });

  it('differs between seeds', () => {
    expect(drawRng(freshRng(1), 'catch').rng.next()).not.toBe(drawRng(freshRng(2), 'catch').rng.next());
  });
});
