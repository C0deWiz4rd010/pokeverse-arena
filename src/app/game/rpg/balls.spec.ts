import { describe, expect, it } from 'vitest';
import { DUSK_BONUS, NET_BONUS, QUICK_BONUS, ballBonus, type BallContext } from './balls';

const day: BallContext = { turn: 3, night: false, cave: false, types: ['normal'] };

describe('ballBonus', () => {
  it('is 1 for plain balls and unmet conditions', () => {
    for (const ball of ['poke-ball', 'great-ball', 'premier-ball', 'quick-ball', 'dusk-ball', 'net-ball'] as const) {
      expect(ballBonus(ball, day)).toBe(1);
    }
  });

  it('rewards the Quick Ball on turn one, the Dusk Ball in the dark and the Net Ball on bugs and water', () => {
    expect(ballBonus('quick-ball', { ...day, turn: 1 })).toBe(QUICK_BONUS);
    expect(ballBonus('dusk-ball', { ...day, night: true })).toBe(DUSK_BONUS);
    expect(ballBonus('dusk-ball', { ...day, cave: true })).toBe(DUSK_BONUS);
    expect(ballBonus('net-ball', { ...day, types: ['flying', 'water'] })).toBe(NET_BONUS);
    expect(ballBonus('net-ball', { ...day, types: ['bug'] })).toBe(NET_BONUS);
  });
});
