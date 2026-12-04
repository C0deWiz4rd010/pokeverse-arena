import { describe, expect, it } from 'vitest';
import { oddsTier, oddsVerdict, teamPower, typeEdge, winOdds } from './odds';
import type { Battler } from '../engine';

function battler(bst: number, level = 50): Battler {
  const each = Math.round(bst / 6);
  return {
    id: 1,
    name: 'mon',
    level,
    types: ['normal'],
    stats: {
      hp: each,
      attack: each,
      defense: each,
      'special-attack': each,
      'special-defense': each,
      speed: each,
    },
    moves: [],
  };
}

describe('teamPower', () => {
  it('is zero for an empty team', () => {
    expect(teamPower([])).toBe(0);
  });

  it('scales with the real (already level-scaled) stats', () => {
    const weak = [battler(300, 50)];
    const strong = [battler(600, 50)];
    expect(teamPower(strong)).toBeGreaterThan(teamPower(weak));
  });

  it('counts the level once: the level field adds nothing on top of the stats', () => {
    // Same real stats at a different level label → same power (no double counting).
    expect(teamPower([battler(500, 25)])).toBe(teamPower([battler(500, 75)]));
  });
});

describe('typeEdge / rules', () => {
  const typed = (type: Battler['types'][number]): Battler => ({ ...battler(500), types: [type] });

  it('reads the inverse chart in an Inverse Cup', () => {
    // Water vs Fire: an edge on the normal chart, a liability when inverted.
    expect(typeEdge([typed('water')], [typed('fire')])).toBeGreaterThan(0);
    expect(typeEdge([typed('water')], [typed('fire')], { inverse: true })).toBeLessThan(0);
    expect(winOdds([typed('water')], [typed('fire')], { inverse: true })).toBeLessThan(
      winOdds([typed('water')], [typed('fire')]),
    );
  });
});

describe('oddsVerdict / oddsTier', () => {
  it('maps the odds onto the shared ladder', () => {
    expect(oddsVerdict(70)).toBe('Favoured');
    expect(oddsVerdict(56)).toBe('Slight edge');
    expect(oddsVerdict(50)).toBe('Even match');
    expect(oddsVerdict(40)).toBe('Underdog');
    expect(oddsVerdict(20)).toBe('Long shot');
    expect(oddsTier(60)).toBe('up');
    expect(oddsTier(50)).toBe('even');
    expect(oddsTier(30)).toBe('down');
  });
});

describe('winOdds', () => {
  it('is ~50% for evenly matched teams', () => {
    const odds = winOdds([battler(500)], [battler(500)]);
    expect(odds).toBeGreaterThanOrEqual(45);
    expect(odds).toBeLessThanOrEqual(55);
  });

  it('favours the stronger team', () => {
    expect(winOdds([battler(600)], [battler(350)])).toBeGreaterThan(60);
    expect(winOdds([battler(350)], [battler(600)])).toBeLessThan(40);
  });

  it('never reports a certainty', () => {
    expect(winOdds([battler(700)], [battler(200)])).toBeLessThanOrEqual(95);
    expect(winOdds([battler(200)], [battler(700)])).toBeGreaterThanOrEqual(5);
  });

  it('handles two empty teams as a coin flip', () => {
    expect(winOdds([], [])).toBe(50);
  });
});
