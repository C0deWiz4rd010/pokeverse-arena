import { describe, expect, it } from 'vitest';
import { NATURES } from '../../core/utils/natures';
import { HIDDEN_ABILITY_CHANCE, evolvedAbility, rollAbility, rollNature } from './individual';

const slot = (name: string, slotNo: number, is_hidden = false) => ({ ability: { name, url: '' }, slot: slotNo, is_hidden });
const slots = [slot('blaze', 1), slot('solar-power', 3, true)];

describe('individuals', () => {
  it('rolls the same nature for the same seed and key, and spreads over all of them', () => {
    expect(rollNature(7, 'm1')).toBe(rollNature(7, 'm1'));
    const seen = new Set(Array.from({ length: 600 }, (_, i) => rollNature(7, `m${i}`)));
    expect(seen.size).toBe(NATURES.length);
  });

  it('gives the hidden ability only rarely, and only abilities the engine models', () => {
    const rolled = Array.from({ length: 1000 }, (_, i) => rollAbility([slot('torrent', 1), slot('sturdy', 3, true)], 1, `m${i}`));
    const hidden = rolled.filter((a) => a === 'sturdy').length / rolled.length;
    expect(hidden).toBeGreaterThan(HIDDEN_ABILITY_CHANCE / 2);
    expect(hidden).toBeLessThan(HIDDEN_ABILITY_CHANCE * 2);
    expect(rollAbility([slot('not-a-thing', 1)], 1, 'm1')).toBeUndefined();
  });

  it('keeps the kind of ability through an evolution', () => {
    expect(evolvedAbility(slots, [slot('torrent', 1), slot('sturdy', 3, true)], 'blaze')).toBe('torrent');
    expect(evolvedAbility([slot('torrent', 1), slot('blaze', 3, true)], [slot('torrent', 1), slot('sturdy', 3, true)], 'blaze')).toBe('sturdy');
  });
});
