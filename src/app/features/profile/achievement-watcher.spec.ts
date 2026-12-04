import { describe, expect, it } from 'vitest';
import { diffUnlocked } from './achievement-diff';

describe('diffUnlocked', () => {
  it('baselines silently on the very first run', () => {
    const d = diffUnlocked(['first-badge', 'tour-win'], null);
    expect(d.newly).toEqual([]);
    expect(d.nextSeen).toEqual(['first-badge', 'tour-win']);
  });

  it('reports only ids not yet seen', () => {
    const d = diffUnlocked(['first-badge', 'tour-win', 'champion'], ['first-badge']);
    expect(d.newly).toEqual(['tour-win', 'champion']);
  });

  it('reports nothing when the sets match', () => {
    expect(diffUnlocked(['a', 'b'], ['a', 'b']).newly).toEqual([]);
  });

  it('keeps earned ids when their test stops passing, so they never toast twice', () => {
    const afterLoss = diffUnlocked([], ['first-badge', 'tour-win']);
    expect(afterLoss.newly).toEqual([]);
    expect(afterLoss.nextSeen).toEqual(['first-badge', 'tour-win']);
    expect(diffUnlocked(['first-badge'], [...afterLoss.nextSeen]).newly).toEqual([]);
  });

  it('appends new ids to the earned set', () => {
    expect(diffUnlocked(['b', 'a'], ['a']).nextSeen).toEqual(['a', 'b']);
  });
});
