import { describe, expect, it } from 'vitest';
import { TRAITS, card, ctx } from '../../game/modes/poker/cards.testing';
import { letterGroups } from './groups';

describe('letterGroups', () => {
  const names = (hand: Parameters<typeof letterGroups>[0], over = {}) =>
    letterGroups(hand, ctx(over), TRAITS).map(
      ({ letter, word, at }) => `${letter} ${word} ${at.length}`,
    );

  it('shows the four best groups, big ones first, and no single cards', () => {
    const hand = [
      card({ color: 'blue', types: ['water'], shape: 'fish' }),
      card({ color: 'blue', types: ['water'], shape: 'fish' }),
      card({ color: 'blue', types: ['fire'], shape: 'wings' }),
      card({ color: 'red', types: ['fire'], shape: 'wings' }),
      card({ color: 'red', types: ['ice'] }),
      card({ color: 'green' }),
    ];
    const all = names(hand);
    expect(all[0]).toBe('A blue 3');
    expect(all).toHaveLength(4);
    expect(all.join()).not.toMatch(/green|ice/);
  });

  it('leaves out what does not count in this round', () => {
    const hand = [
      card({ color: 'blue', types: ['water'], shape: 'fish' }),
      card({ color: 'blue', types: ['water'], shape: 'fish' }),
    ];
    expect(names(hand, { round: 2 })).toEqual(['A blue 2', 'B water 2']);
    expect(names(hand, { round: 6, boss: 'fog' }).join()).not.toContain('blue');
  });

  it('ranks equal groups by what they pay with the charms, unless the charm is asleep', () => {
    const hand = [1, 2, 3].map(() => card({ color: 'blue', types: ['water'] }));
    expect(names(hand)[0]).toBe('A blue 3');
    expect(names(hand, { charms: ['expert-belt'] })[0]).toBe('A water 3');
    expect(names(hand, { charms: ['expert-belt'], boss: 'sleepy' })[0]).toBe('A blue 3');
  });

  it('selects the five strongest of a bigger group, in the order of the hand', () => {
    const hand = [10, 60, 20, 50, 30, 40, 70].map((chips) => card({ color: 'blue', chips }));
    expect(letterGroups(hand, ctx(), TRAITS)[0]!.pick).toEqual([1, 3, 4, 5, 6]);
  });
});
