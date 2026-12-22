import { describe, expect, it } from 'vitest';
import { ballBonus } from './balls';
import { catchChance, type RpgBallId } from './catch';
import { useFieldItem } from './inventory';
import { ITEMS, ITEM_ORDER, isBall } from './items-catalog';
import { makePartyMon } from './party';
import { defaultSave } from './save';
import type { PartyMon, RpgSave } from './rpg-types';

const withBag = (mon: Partial<PartyMon>, bag: RpgSave['bag']): RpgSave => ({
  ...defaultSave('Red'),
  party: [{ ...makePartyMon('pikachu', 25, 20, 100), ...mon }],
  bag,
});

describe('balls', () => {
  it('never turns any ball into an impossible chance', () => {
    for (const ball of ITEM_ORDER.filter(isBall)) {
      for (const turn of [1, 2]) {
        for (const night of [false, true]) {
          const bonus = ballBonus(ball, { turn, night, cave: night, types: ['water'] });
          const chance = catchChance(Math.min(255, 120 * bonus), 0.5, 'none', ball as RpgBallId);
          expect(chance, ball).toBeGreaterThan(0);
          expect(chance, ball).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('field supplies', () => {
  it('gives PP back to the chosen move and keeps the Ether when it would do nothing', () => {
    const save = withBag({ moves: ['tackle', 'ember'], pp: [3, 25] }, { ether: 2 });
    const used = useFieldItem(save, 'ether', 0, { max: [35, 25], move: 0 });
    expect(used.save!.party[0]!.pp).toEqual([13, 25]);
    expect(used.save!.bag.ether).toBe(1);
    expect(useFieldItem(save, 'ether', 0, { max: [35, 25], move: 1 }).save).toBeUndefined();
    expect(ITEMS['max-ether'].pp).toBe(Infinity);
    const full = useFieldItem(withBag({ moves: ['tackle'], pp: [1] }, { 'max-ether': 1 }), 'max-ether', 0, { max: [35], move: 0 });
    expect(full.save!.party[0]!.pp).toEqual([35]);
  });

  it('heals and revives to full with the Max items', () => {
    const hurt = useFieldItem(withBag({ currentHp: 7 }, { 'max-potion': 1 }), 'max-potion', 0);
    expect(hurt.save!.party[0]!.currentHp).toBe(100);
    const down = useFieldItem(withBag({ currentHp: 0 }, { 'max-revive': 1 }), 'max-revive', 0);
    expect(down.save!.party[0]!.currentHp).toBe(100);
  });
});
