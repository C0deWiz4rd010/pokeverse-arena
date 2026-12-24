import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { asWorn, readWorn, wornItem } from './worn';

describe('worn items', () => {
  beforeEach(() => localStorage.clear());

  it('keeps unknown kinds and drops what is no item id', () => {
    const stored = { frame: 'frame:dots', hat: 'hat:crown', a: 7, b: '', c: 'x'.repeat(1000) };
    expect(asWorn(stored)).toEqual({ frame: 'frame:dots', hat: 'hat:crown' });
    for (const bad of [null, 7, 'x', ['frame:dots']]) expect(asWorn(bad)).toBeUndefined();
  });

  it('wears nothing that was not bought', () => {
    const worn = { frame: 'frame:dots' };
    expect(wornItem(worn, {}, 'frame')).toBeNull();
    expect(wornItem(worn, { 'frame:dots': 150 }, 'frame')).toBe('frame:dots');
    expect(wornItem({}, { 'frame:dots': 150 }, 'frame')).toBeNull();
  });

  it('starts bare over a damaged value', () => {
    localStorage.setItem('pv:shop:worn', '{"v":1,"data":5}');
    expect(readWorn(appStore)).toEqual({});
  });
});
