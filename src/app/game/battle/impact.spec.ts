import { describe, expect, it } from 'vitest';
import { hitEffect, impactOf, type HitInput } from './impact';

const hit = (share: number, extra: Partial<HitInput> = {}) =>
  impactOf({
    lost: share * 1000,
    maxHp: 1000,
    crit: false,
    effectiveness: 1,
    ko: false,
    ...extra,
  });

describe('impactOf', () => {
  it('steps the tier with the share of HP lost', () => {
    expect([0.119, 0.12, 0.329, 0.33, 0.599, 0.6].map((s) => hit(s).tier)).toEqual([
      'light',
      'solid',
      'solid',
      'heavy',
      'heavy',
      'massive',
    ]);
  });

  it('raises a KO by one tier, up to massive', () => {
    expect(hit(0.1, { ko: true }).tier).toBe('solid');
    expect(hit(0.9, { ko: true }).tier).toBe('massive');
  });

  it('weighs the share, plus a bonus for crits and super-effective hits', () => {
    expect(hit(0.25).power).toBe(0.4);
    expect(hit(0.25, { crit: true }).power).toBe(0.7);
    expect(hit(0.25, { effectiveness: 2 }).power).toBe(0.7);
    expect(hit(0.9, { crit: true }).power).toBe(1);
  });

  it('holds the hit between 40 and 170 ms', () => {
    expect(hit(0).freezeMs).toBe(40);
    expect(hit(1).freezeMs).toBe(170);
  });

  it('gives an immunity no weight at all', () => {
    expect(hit(0.5, { effectiveness: 0 })).toMatchObject({
      effect: 'immune',
      tier: 'light',
      power: 0,
      freezeMs: 0,
    });
  });

  it('keeps the share within 0 and 1', () => {
    expect(hit(3).share).toBe(1);
    expect(impactOf({ lost: 5, maxHp: 0, crit: false, effectiveness: 1, ko: false }).share).toBe(0);
  });

  it('names the effect of a multiplier', () => {
    expect([0, 0.25, 1, 2, 4].map(hitEffect)).toEqual([
      'immune',
      'resist',
      'neutral',
      'super',
      'super',
    ]);
  });
});
