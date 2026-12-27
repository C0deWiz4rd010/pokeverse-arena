import { DEFAULT_OPTIONS, asRiftOptions } from './options';

describe('asRiftOptions', () => {
  const all = {
    tempo: 70,
    warnPct: 160,
    damagePct: 40,
    auto: true,
    swap: true,
    calm: false,
    outlines: true,
    buzz: false,
    taught: true,
    risk: 3,
  };

  it('keeps what is right', () => {
    expect(asRiftOptions(all)).toEqual(all);
    expect(asRiftOptions({ ...DEFAULT_OPTIONS })).toEqual(DEFAULT_OPTIONS);
  });

  it('puts right one field at a time', () => {
    for (const key of Object.keys(all) as (keyof typeof all)[]) {
      const fixed = { ...all, [key]: DEFAULT_OPTIONS[key] };
      expect(asRiftOptions({ ...all, [key]: 'nonsense' }), key).toEqual(fixed);
      const older: Partial<typeof all> = { ...all };
      delete older[key];
      expect(asRiftOptions(older), key).toEqual(fixed);
    }
    for (const risk of [6, -1, 1.5, '2']) {
      expect(asRiftOptions({ ...all, risk })).toEqual({ ...all, risk: 0 });
    }
    // Between two steps is none.
    expect(asRiftOptions({ ...all, tempo: 75 })).toEqual({ ...all, tempo: 100 });
  });

  it('leaves out what it does not know, and gives up where there is nothing to read', () => {
    expect(asRiftOptions({ later: 1 })).toEqual(DEFAULT_OPTIONS);
    for (const nonsense of [null, 7, 'x', [all]]) expect(asRiftOptions(nonsense)).toBeUndefined();
  });
});
