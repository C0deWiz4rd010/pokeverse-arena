import { describe, expect, it } from 'vitest';
import { isFamilyMiss } from './compare';
import { lineupSorted } from './lineup';
import { TRAITS } from './page.testing';
import { bridgeScore, cryWorth, dossierWorth, lineupScore, pageCoins, stars } from './score';
import type { BridgeState, CryState, DossierState, LineupState } from './types';

/** Charizard: 4 and 5 are its family, 150 and up are strangers. */
const dossier: DossierState = {
  answer: 6,
  textLang: 'en',
  hints: 0,
  guesses: [6],
  status: 'solved',
};
const cry: CryState = { answer: 6, guesses: [6], mode: 'audio', status: 'solved' };

describe('scores', () => {
  it('charges hints and misses on the file, not family misses', () => {
    expect(dossierWorth(dossier, TRAITS)).toBe(100);
    expect(dossierWorth({ ...dossier, hints: 2, guesses: [150, 5, 6] }, TRAITS)).toBe(65);
    expect(dossierWorth({ ...dossier, hints: 5, guesses: [150, 151, 152, 153] }, TRAITS)).toBe(10);
  });

  it('pays the cry by counted try, at most 60 on the card', () => {
    expect(isFamilyMiss(5, 6, TRAITS)).toBe(true);
    const at = (guesses: number[], mode: CryState['mode'] = 'audio') =>
      cryWorth({ ...cry, guesses, mode }, TRAITS);
    expect([at([6]), at([150, 6]), at([150, 151, 6]), at([150, 151, 152])]).toEqual([
      100, 60, 30, 0,
    ]);
    expect([at([5, 6]), at([5, 4, 6])]).toEqual([100, 60]);
    expect([at([6], 'card'), at([150, 6], 'card'), at([150, 151, 6], 'card')]).toEqual([
      60, 40, 20,
    ]);
  });

  it('gives 20 for a place right at once and 10 for one found on the second check', () => {
    const ids = [6, 1, 25, 143, 10];
    const sorted = lineupSorted(ids, 'h', TRAITS);
    const [a, b, c, d, e] = sorted as [number, number, number, number, number];
    const lineup: LineupState = {
      key: 'h',
      ids,
      order: sorted,
      first: [b, a, c, d, e],
      checks: 2,
      status: 'solved',
    };
    expect(lineupScore(lineup, TRAITS)).toBe(80);
    expect(lineupScore({ ...lineup, first: sorted, checks: 1 }, TRAITS)).toBe(100);
    expect(lineupScore({ ...lineup, checks: 1, status: 'failed' }, TRAITS)).toBe(0);
  });

  it('takes 15 per extra link and 5 per undo off the bridge, never below 10', () => {
    const bridge: BridgeState = {
      start: 1,
      goal: 4,
      path: [1, 2, 3, 4],
      undos: 0,
      status: 'solved',
    };
    expect(bridgeScore(bridge)).toBe(100);
    expect(bridgeScore({ ...bridge, path: [1, 2, 3, 5, 4], undos: 2 })).toBe(75);
    expect(bridgeScore({ ...bridge, undos: 40 })).toBe(10);
    expect(bridgeScore({ ...bridge, status: 'failed' })).toBe(0);
  });

  it('sets the stars and coins', () => {
    expect([159, 160, 260, 339, 340].map(stars)).toEqual([0, 1, 2, 2, 3]);
    expect([0, 1, 339, 340].map(pageCoins)).toEqual([0, 40, 40, 60]);
  });
});
