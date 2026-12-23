import { describe, expect, it } from 'vitest';
import { ITEMS, ITEM_ORDER } from './items-catalog';
import { defaultSave } from './save';
import { buyItems, buyLimit, martStock, needsConfirm, sellItems, sellPrice, sellable, unitPrice } from './shop';

const badges = ['Hive Badge', 'Boulder Badge', 'Knuckle Badge', 'Tide Badge'];
const save = (money: number, bag = {}) => ({ ...defaultSave('Red', false, 1), money, bag });

describe('Mart stock', () => {
  it('grows with every badge and never drops anything', () => {
    let before: string[] = [];
    for (let n = 0; n <= 4; n++) {
      const stock = martStock(badges.slice(0, n));
      expect(stock).toEqual(expect.arrayContaining(before));
      expect(stock.length).toBeGreaterThan(before.length);
      before = stock;
    }
  });

  it('starts with the basics and keeps the strong things for later', () => {
    expect(martStock([])).toContain('poke-ball');
    expect(martStock([])).not.toContain('ultra-ball');
    expect(martStock(badges.slice(0, 1))).toContain('great-ball');
    expect(martStock(badges.slice(0, 3))).toContain('ultra-ball');
    expect(martStock(badges)).toEqual(expect.arrayContaining(['max-potion', 'max-revive']));
    expect(martStock(badges)).not.toContain('premier-ball');
  });

  it('neither sells nor buys back berries', () => {
    for (const id of ITEM_ORDER.filter((i) => ITEMS[i].category === 'berry')) {
      expect(martStock(badges)).not.toContain(id);
      expect(sellable(id)).toBe(false);
    }
  });

  it('orders every catalogue item once', () => {
    expect([...ITEM_ORDER].sort()).toEqual(Object.keys(ITEMS).sort());
  });
});

describe('buying and selling', () => {
  it('limits the count by money, ownership and 99', () => {
    expect(buyLimit(save(1000), 'poke-ball')).toBe(5);
    expect(buyLimit(save(1_000_000), 'poke-ball')).toBe(99);
    expect(buyLimit(save(9000), 'exp-share')).toBe(1);
    expect(buyLimit(save(9000, { 'exp-share': 1 }), 'exp-share')).toBe(0);
    expect(buyLimit(save(180), 'poke-ball', 0.9)).toBe(1);
  });

  it('takes the money, adds the items and throws in a Premier Ball per ten Poké Balls', () => {
    const bought = buyItems(save(3000), 'poke-ball', 10)!;
    expect(bought.money).toBe(1000);
    expect(bought.bag).toEqual({ 'poke-ball': 10, 'premier-ball': 1 });
    expect(buyItems(save(3000), 'poke-ball', 16)).toBeNull();
    expect(unitPrice('potion', 0.9)).toBe(270);
  });

  it('pays half and removes what was sold', () => {
    const sold = sellItems(save(100, { potion: 2 }), 'potion', 2)!;
    expect(sold.money).toBe(400);
    expect(sold.bag).toEqual({});
    expect(sellItems(save(0, { potion: 1 }), 'potion', 2)).toBeNull();
  });

  it('never buys key items and never pays more than it charges', () => {
    expect(sellable('exp-share')).toBe(false);
    expect(sellable('old-rod')).toBe(false);
    expect(sellItems(save(0, { 'old-rod': 1 }), 'old-rod', 1)).toBeNull();
    for (const id of martStock(badges)) expect(sellPrice(id)).toBeLessThan(unitPrice(id, 0.9));
  });

  it('asks before held items and expensive ones go', () => {
    expect(needsConfirm('lum-berry')).toBe(true);
    expect(needsConfirm('hyper-potion')).toBe(true);
    expect(needsConfirm('potion')).toBe(false);
  });
});
