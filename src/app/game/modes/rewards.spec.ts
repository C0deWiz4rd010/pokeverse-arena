import { describe, expect, it } from 'vitest';
import {
  DAILY_COIN_CAP,
  EMPTY_LEDGER,
  asLedger,
  award,
  isSameLedgerDay,
  milestone,
} from './rewards';

const DAY = '2026-12-23';
const NEXT = '2026-12-24';

describe('mode rewards', () => {
  it('caps the coins of a day and starts over on the next', () => {
    const first = award(EMPTY_LEDGER, 100, DAY);
    const second = award(first.ledger, 100, DAY);
    expect([first.granted, second.granted]).toEqual([100, DAILY_COIN_CAP - 100]);
    expect(award(second.ledger, 1, DAY)).toEqual({ ledger: second.ledger, granted: 0 });
    const next = award(second.ledger, 60, NEXT);
    expect(next.ledger).toMatchObject({ total: 210, day: NEXT, today: 60 });
  });

  it('does not open a second cap when the clock is set back', () => {
    const full = award(EMPTY_LEDGER, DAILY_COIN_CAP, NEXT).ledger;
    expect(award(full, 10, DAY).granted).toBe(0);
  });

  it('pays again once a clock that was far ahead is corrected', () => {
    const ahead = award(EMPTY_LEDGER, DAILY_COIN_CAP, '2027-12-23').ledger;
    const back = award(ahead, 100, DAY);
    expect(back.granted).toBe(100);
    expect(back.ledger).toMatchObject({ total: 250, day: DAY, today: 100 });
    expect(award(ahead, 10, '2027-12-21').granted).toBe(0);
  });

  it('ignores nonsense amounts', () => {
    for (const amount of [0, -5, Number.NaN, Infinity])
      expect(award(EMPTY_LEDGER, amount, DAY).granted).toBe(0);
    expect(award(EMPTY_LEDGER, 7.9, DAY).granted).toBe(7);
  });

  it('pays a milestone once, the part over the cap on a later day', () => {
    const busy = award(EMPTY_LEDGER, 130, DAY).ledger;
    const part = milestone(busy, 'daybook:streak7', 50, DAY);
    expect(part.granted).toBe(20);
    expect(milestone(part.ledger, 'daybook:streak7', 50, DAY).granted).toBe(0);
    const rest = milestone(part.ledger, 'daybook:streak7', 50, NEXT);
    expect(rest.granted).toBe(30);
    expect(milestone(rest.ledger, 'daybook:streak7', 50, '2026-12-25').granted).toBe(0);
  });

  it('keeps the good fields of a damaged ledger', () => {
    expect(asLedger({ total: 80, day: 5, today: -1, milestones: { a: 10, b: 'x' } })).toEqual({
      total: 80,
      day: null,
      today: 0,
      milestones: { a: 10 },
    });
    expect(asLedger(7)).toBeUndefined();
  });
});

describe('isSameLedgerDay', () => {
  it('covers the latest day and up to two days before it', () => {
    expect(isSameLedgerDay('2027-03-01', '2027-03-01')).toBe(true);
    expect(isSameLedgerDay('2027-03-01', '2027-02-28')).toBe(true);
    expect(isSameLedgerDay('2027-03-01', '2027-02-27')).toBe(true);
    expect(isSameLedgerDay('2027-03-01', '2027-02-26')).toBe(false);
    expect(isSameLedgerDay('2027-03-01', '2027-03-02')).toBe(false);
    expect(isSameLedgerDay(null, '2027-03-01')).toBe(false);
  });
});
