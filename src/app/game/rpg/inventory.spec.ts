import { describe, expect, it } from 'vitest';
import { addItem, consumeItem, spend, takeHeld, useFieldItem } from './inventory';
import { makePartyMon } from './party';
import { defaultSave } from './save';

const save = () => ({ ...defaultSave(), party: [{ ...makePartyMon('pikachu', 25, 10, 30), currentHp: 5 }], bag: {} });

describe('rpg inventory', () => {
  it('adds and consumes without touching the given save', () => {
    const s = save();
    const two = addItem(s, 'potion', 2);
    expect(s.bag).toEqual({});
    expect(consumeItem(consumeItem(two, 'potion')!, 'potion')!.bag).toEqual({});
    expect(consumeItem(s, 'potion')).toBeNull();
  });

  it('spends only what is there', () => {
    expect(spend(save(), 4000)).toBeNull();
    expect(spend(save(), 1000)!.money).toBe(2000);
  });

  it('returns a new save only when the item does something', () => {
    const s = addItem(save(), 'potion');
    const used = useFieldItem(s, 'potion', 0);
    expect(used.save!.party[0]!.currentHp).toBe(25);
    expect(used.save!.bag).toEqual({});
    expect(s.party[0]!.currentHp).toBe(5);
    expect(useFieldItem(addItem(save(), 'antidote'), 'antidote', 0)).toEqual({ message: 'It would have no effect.' });
  });

  it('puts a held item back into the Bag', () => {
    const held = useFieldItem(addItem(save(), 'leftovers'), 'leftovers', 0).save!;
    expect(takeHeld(held, 0)!.save!.bag).toEqual({ leftovers: 1 });
    expect(takeHeld(save(), 0)).toBeNull();
  });
});
