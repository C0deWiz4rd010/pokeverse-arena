import { defaultSave } from '../../../game/rpg/save';
import { hudChips } from './hud-chips';

describe('place chip', () => {
  it('names the Depths floor and shards only while down there', () => {
    const run = { seed: 1, floor: 7, relics: [], used: [], beaten: 5, shards: 24 };
    const save = { ...defaultSave('Red'), depths: { shards: 0, deepest: 7, best: 0, guardians: 1, runs: 1, lift: 6, run } };
    expect(hudChips(save, 'depths:1:7', '2026-01-01').depths).toEqual({ floor: 7, shards: 24 });
    expect(hudChips(save, 'cave', '2026-01-01')).toEqual({ meal: null, outbreak: null, depths: null });
    expect(hudChips(null, undefined, '2026-01-01').depths).toBeNull();
  });
});
