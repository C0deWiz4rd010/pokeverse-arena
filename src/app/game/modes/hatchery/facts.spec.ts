import { HATCHERY_META_KEY, NO_HATCHERY_FACTS, asHatcheryFacts } from './facts';
import * as meta from './meta';

const { EMPTY_HATCHERY_META, asHatcheryMeta } = meta;

describe('what the profile reads of the Hatchery', () => {
  it('is the longest chain and the clean big orders', () => {
    const own = { ...EMPTY_HATCHERY_META, runs: 3, chain: 4, big: 2, bigClean: 1 };
    expect(asHatcheryFacts(own)).toEqual({ chain: 4, bigClean: 1 });
    expect(asHatcheryFacts(EMPTY_HATCHERY_META)).toEqual(NO_HATCHERY_FACTS);
    expect(meta.HATCHERY_META_KEY).toBe(HATCHERY_META_KEY);
  });

  // An achievement stays for good, so a damaged save must not count more than the page does.
  it('counts a damaged save like the game itself', () => {
    for (const bad of [-1, '4', 2.5, null, undefined, [4]]) {
      const raw = { v: 1, chain: bad, bigClean: bad };
      expect(asHatcheryFacts(raw), String(bad)).toEqual(NO_HATCHERY_FACTS);
      expect(asHatcheryMeta(raw)).toMatchObject(NO_HATCHERY_FACTS);
    }
    for (const raw of [null, 'x', { v: 2, chain: 9 }]) {
      expect(asHatcheryFacts(raw)).toBeUndefined();
    }
  });
});
