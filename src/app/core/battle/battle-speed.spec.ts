import { beforeEach, describe, expect, it } from 'vitest';
import { readBattleSpeed, writeBattleSpeed } from './battle-speed';

describe('battle speed', () => {
  beforeEach(() => localStorage.clear());

  it('is 1x until chosen, and keeps the choice', () => {
    expect(readBattleSpeed()).toBe(1);
    writeBattleSpeed(3);
    expect(localStorage.getItem('pv:battle:speed')).toBe('3');
    expect(readBattleSpeed()).toBe(3);
  });

  it('reads anything else as 1x', () => {
    for (const bad of ['0', '4', '2.5', 'fast', '', 'NaN']) {
      localStorage.setItem('pv:battle:speed', bad);
      expect(readBattleSpeed(), bad).toBe(1);
    }
  });
});
