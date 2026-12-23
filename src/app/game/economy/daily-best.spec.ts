import { describe, expect, it } from 'vitest';
import { EMPTY_DAY_PAY, asDayPay, paidOn, payBest, type DayPay } from './daily-best';

const DAY = '2026-12-23';
const NEXT = '2026-12-24';

/** Book several results one after the other; returns what each one paid. */
function book(...results: readonly (readonly [string, number, string])[]) {
  let state: DayPay = EMPTY_DAY_PAY;
  const paid = results.map(([id, amount, day]) => {
    const out = payBest(state, id, amount, day);
    state = out.state;
    return out.granted;
  });
  return { state, paid };
}

describe('best result of the day', () => {
  it('pays only what a better result adds, and nothing for a worse or equal one', () => {
    const { state, paid } = book(
      ['spire', 145, DAY],
      ['spire', 300, DAY],
      ['spire', 90, DAY],
      ['spire', 300, DAY],
    );
    expect(paid).toEqual([145, 155, 0, 0]);
    expect(paidOn(state, 'spire', DAY)).toBe(300);
  });

  it('keeps the same state when nothing is paid', () => {
    const { state } = book(['spire', 100, DAY]);
    expect(payBest(state, 'spire', 100, DAY).state).toBe(state);
  });

  it('counts every game on its own', () => {
    expect(book(['spire', 100, DAY], ['cup', 80, DAY], ['spire', 110, DAY]).paid).toEqual([
      100, 80, 10,
    ]);
  });

  it('starts over on the next day', () => {
    const { state, paid } = book(['spire', 100, DAY], ['cup', 50, DAY], ['spire', 60, NEXT]);
    expect(paid).toEqual([100, 50, 60]);
    expect(state).toEqual({ day: NEXT, paid: { spire: 60 } });
  });

  it('does not open a new day when the clock is set back a little', () => {
    const { state, paid } = book(['spire', 100, NEXT], ['spire', 120, DAY], ['spire', 120, NEXT]);
    expect(paid).toEqual([100, 20, 0]);
    expect(state.day).toBe(NEXT);
  });

  it('ignores nonsense amounts', () => {
    for (const amount of [0, -5, Number.NaN, Infinity])
      expect(payBest(EMPTY_DAY_PAY, 'spire', amount, DAY)).toEqual({
        state: EMPTY_DAY_PAY,
        granted: 0,
      });
    expect(payBest(EMPTY_DAY_PAY, 'spire', 7.9, DAY).granted).toBe(7);
  });

  it('keeps the good fields of a damaged ledger', () => {
    expect(asDayPay({ day: DAY, paid: { spire: 10, cup: 'x', rest: -1, half: 1.5 } })).toEqual({
      day: DAY,
      paid: { spire: 10 },
    });
    expect(asDayPay({ day: 5, paid: { spire: 10 } })).toEqual({ day: null, paid: { spire: 10 } });
    expect(asDayPay({ day: DAY, paid: [1] })).toEqual({ day: DAY, paid: {} });
    expect(asDayPay('broken')).toBeUndefined();
  });

  it('caps a crafted ledger', () => {
    const many = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`id${i}`, 1]));
    expect(Object.keys(asDayPay({ day: DAY, paid: many })!.paid).length).toBeLessThan(100);
  });

  it('treats ids that name object internals like any other id', () => {
    for (const id of ['__proto__', 'constructor', 'toString']) {
      const { paid } = book([id, 50, DAY], [id, 60, DAY]);
      expect(paid).toEqual([50, 10]);
    }
    const crafted = asDayPay(JSON.parse(`{"day":"${DAY}","paid":{"__proto__":{"spire":999}}}`))!;
    expect(paidOn(crafted, 'spire', DAY)).toBe(0);
  });
});
