import { NO_SAFARI_FACTS, SAFARI_META_KEY, asSafariFacts } from './facts';
import * as meta from './meta';

describe('what the profile reads of the Safari', () => {
  it('is best result, complete areas and calm runs, also from an old save', () => {
    const raw = { v: 1, runs: 12, stars: 20, best: 1012, rank: 2, calm: 4, complete: [285, 290] };
    expect(asSafariFacts(raw)).toEqual({ best: 1012, complete: 2, calm: 4 });
    expect(asSafariFacts(meta.EMPTY_SAFARI_META)).toEqual(NO_SAFARI_FACTS);
    expect(meta.SAFARI_META_KEY).toBe(SAFARI_META_KEY);
  });

  // An achievement stays for good, so a damaged list must not count more than the page does.
  it('counts complete areas like the Safari itself', () => {
    for (const complete of [['x'], [null], [285, 285], [285, 'x', 290]]) {
      const raw = { v: 1, complete };
      const own = meta.asSafariMeta(raw)!.complete.length;
      expect(asSafariFacts(raw)!.complete, JSON.stringify(complete)).toBe(own);
    }
    expect(asSafariFacts({ v: 1, complete: ['x'] })!.complete).toBe(0);
    expect(asSafariFacts({ v: 1, complete: [285, 285] })!.complete).toBe(1);
  });

  it('takes a damaged number for 0 and refuses another version', () => {
    expect(asSafariFacts({ v: 1, best: -1, complete: 'x', calm: '9' })).toEqual(NO_SAFARI_FACTS);
    for (const raw of [null, 'x', { v: 2, best: 5 }]) expect(asSafariFacts(raw)).toBeUndefined();
  });
});
