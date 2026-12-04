import { describe, expect, it } from 'vitest';
import {
  STARTER_POUCH,
  addBalls,
  attemptCatch,
  catchBounty,
  catchChance,
  dailyRestock,
  fleesAfterMiss,
  parsePouch,
  rarityForDex,
  regionCaught,
  regionCompletion,
  rollEncounter,
  spendBall,
} from './encounters';
import { regionById } from './regions';

const kanto = regionById('kanto')!;

describe('wild encounters', () => {
  it('rolls a deterministic encounter within the region dex range', () => {
    const a = rollEncounter(kanto, 5);
    const b = rollEncounter(kanto, 5);
    expect(a).toEqual(b);
    expect(a.dex).toBeGreaterThanOrEqual(kanto.dexStart);
    expect(a.dex).toBeLessThanOrEqual(kanto.dexEnd);
    expect(a.level).toBeGreaterThan(0);
  });

  it('improves catch odds with better balls (capped)', () => {
    const enc = rollEncounter(kanto, 'x');
    expect(catchChance(enc, 'ultra')).toBeGreaterThanOrEqual(catchChance(enc, 'poke'));
    expect(catchChance(enc, 'ultra')).toBeLessThanOrEqual(0.95);
  });

  it('resolves a catch against an explicit roll', () => {
    const enc = { dex: 25, name: '#25', level: 10, rarity: 'common' as const, catchRate: 0.7 };
    expect(attemptCatch(enc, 'poke', 0.1)).toBe(true);
    expect(attemptCatch(enc, 'poke', 0.99)).toBe(false);
  });

  it('gives every species a fixed rarity in its area; legendaries are always rare', () => {
    expect(rarityForDex(kanto, 25)).toBe(rarityForDex(kanto, 25));
    expect(rarityForDex(kanto, 150)).toBe('rare');
    expect(rarityForDex(kanto, 151)).toBe('rare');
    for (let i = 0; i < 40; i++) {
      const enc = rollEncounter(kanto, `r${i}`);
      expect(enc.rarity).toBe(rarityForDex(kanto, enc.dex));
    }
  });

  it('leans toward uncaught species once most of the region is registered', () => {
    const caught = new Set<number>();
    for (let d = kanto.dexStart; d <= kanto.dexEnd; d++) if (d % 10 !== 0) caught.add(d);
    let fresh = 0;
    for (let i = 0; i < 200; i++)
      if (!caught.has(rollEncounter(kanto, `b${i}`, caught).dex)) fresh++;
    let blind = 0;
    for (let i = 0; i < 200; i++) if (!caught.has(rollEncounter(kanto, `b${i}`).dex)) blind++;
    expect(fresh).toBeGreaterThan(blind);
  });

  it('keeps a limited, earned ball pouch', () => {
    let pouch = STARTER_POUCH;
    pouch = spendBall(pouch, 'ultra');
    expect(pouch.ultra).toBe(0);
    expect(spendBall(pouch, 'ultra')).toBe(pouch); // nothing left to spend
    const rare = { dex: 150, name: '#150', level: 30, rarity: 'rare' as const, catchRate: 0.25 };
    pouch = addBalls(pouch, catchBounty(rare, true));
    expect(pouch.ultra).toBe(1);
    expect(pouch.poke).toBe(STARTER_POUCH.poke + 1);
    expect(dailyRestock({ poke: 0, great: 0, ultra: 0 })).toEqual({ poke: 10, great: 2, ultra: 0 });
    expect(parsePouch({ poke: 3, great: 'x' })).toEqual({ poke: 3, great: 3, ultra: 1 });
    expect(parsePouch(null)).toEqual(STARTER_POUCH);
  });

  it('rare Pokémon may flee after a miss, common ones never do', () => {
    const common = { dex: 16, name: '#16', level: 5, rarity: 'common' as const, catchRate: 0.7 };
    const rare = { ...common, rarity: 'rare' as const };
    expect(fleesAfterMiss(common, 0)).toBe(false);
    expect(fleesAfterMiss(rare, 0.1)).toBe(true);
    expect(fleesAfterMiss(rare, 0.9)).toBe(false);
  });

  it('computes region completion from the caught set', () => {
    const caught = new Set<number>([1, 2, 3]);
    expect(regionCaught(caught, kanto)).toBe(3);
    expect(regionCompletion(caught, kanto)).toBe(Math.round((3 / 151) * 100));
  });
});
