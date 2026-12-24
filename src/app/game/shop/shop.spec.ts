import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { SHOP_ITEMS, buyItem, canBuySomething } from './catalog';
import { asOwned, ownsItem, readOwned, spentOn } from './owned';

describe('owned items', () => {
  beforeEach(() => localStorage.clear());

  it('adds up what was paid', () => {
    expect(spentOn({})).toBe(0);
    expect(spentOn({ 'accent:lagoon': 150, 'gone:item': 40 })).toBe(190);
  });

  it('keeps unknown items, and items whose price is damaged', () => {
    const stored = { 'hat:crown': 900, 'accent:peach': 'x', 'accent:orchid': -5, big: 1e300 };
    const owned = asOwned(stored)!;
    expect(owned).toEqual({ 'hat:crown': 900, 'accent:peach': 0, 'accent:orchid': 0, big: 0 });
    expect(ownsItem(owned, 'accent:peach')).toBe(true);
  });

  it('refuses what is no list of purchases', () => {
    for (const bad of [null, 7, 'x', ['accent:lagoon']]) expect(asOwned(bad)).toBeUndefined();
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`i${i}`, 1]));
    expect(Object.keys(asOwned(many)!).length).toBeLessThan(1000);
    expect(asOwned({ ['x'.repeat(1000)]: 1 })).toEqual({});
  });

  it('owns nothing that comes with every object', () => {
    expect(ownsItem({}, 'constructor')).toBe(false);
  });

  it('starts empty over a damaged value', () => {
    localStorage.setItem('pv:shop:owned', '{"v":1,"data":[]}');
    expect(readOwned(appStore)).toEqual({});
  });
});

describe('coin shop catalogue', () => {
  it('has unique ids and only the three price steps', () => {
    expect(new Set(SHOP_ITEMS.map((i) => i.id)).size).toBe(SHOP_ITEMS.length);
    for (const i of SHOP_ITEMS) expect([150, 400, 900]).toContain(i.price);
  });

  it('knows whether the coins are enough for something not owned yet', () => {
    expect(canBuySomething({}, 149)).toBe(false);
    expect(canBuySomething({}, 150)).toBe(true);
    const cheap = ['accent:lagoon', 'accent:meadow', 'frame:double', 'frame:dots'];
    const bought = Object.fromEntries(cheap.map((id) => [id, 150]));
    expect(canBuySomething(bought, 399)).toBe(false);
    const all = Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i.price]));
    expect(canBuySomething(all, 9999)).toBe(false);
  });

  it('sells an item once, for exactly its price', () => {
    const bought = buyItem({ old: 1 }, 'accent:lagoon', 150);
    expect(bought).toEqual({ ok: true, owned: { old: 1, 'accent:lagoon': 150 } });
    if (bought.ok)
      expect(buyItem(bought.owned, 'accent:lagoon', 999)).toEqual({ ok: false, why: 'owned' });
  });

  it('refuses with too few coins and unknown items', () => {
    expect(buyItem({}, 'accent:lagoon', 149)).toEqual({ ok: false, why: 'coins' });
    expect(buyItem({}, 'accent:nope', 999)).toEqual({ ok: false, why: 'unknown' });
  });
});
