import { describe, expect, it } from 'vitest';
import { sceneryBackdrop } from '../rpg/backdrops';
import { BACKGROUNDS, BACKGROUND_IDS, backgroundItem, backgroundOf } from './backgrounds';
import { SHOP_ITEMS } from './catalog';

describe('battle backgrounds', () => {
  it('sells exactly the ones that can be drawn', () => {
    const sold = SHOP_ITEMS.filter((i) => i.kind === 'backdrop').map((i) => backgroundOf(i.id));
    expect(sold).toEqual(BACKGROUND_IDS);
    for (const id of BACKGROUND_IDS) {
      const { scenery, hour } = BACKGROUNDS[id];
      const scene = sceneryBackdrop(scenery, hour);
      expect(scene.kind !== 'open' || scene.trees || scene.layers.length > 0, id).toBe(true);
    }
  });

  it('knows no background for other items', () => {
    expect(backgroundOf(backgroundItem('cave'))).toBe('cave');
    for (const other of [null, 'cave', 'frame:dots', 'backdrop:moon', 'backdrop:toString']) {
      expect(backgroundOf(other)).toBeNull();
    }
  });
});
