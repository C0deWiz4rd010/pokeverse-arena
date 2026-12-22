import { describe, expect, it } from 'vitest';
import { I18nText, interpolate } from '../../core/i18n/i18n-params';
import { analyzeRatedTeam, rateTeam, teamCoverage } from './team-rating';

describe('rateTeam', () => {
  it('returns a zero rating for an empty team', () => {
    const r = rateTeam([]);
    expect(r.score).toBe(0);
    expect(r.grade).toBe('D');
    expect(r.offense).toBe(0);
    expect(r.defense).toBe(0);
  });

  it('counts offensive coverage from member STAB types', () => {
    // Fire hits grass/ice/bug/steel ≥2×.
    const r = rateTeam([{ name: 'charmander', types: ['fire'] }]);
    expect(r.offense).toBeGreaterThanOrEqual(4);
    expect(r.score).toBeGreaterThan(0);
  });

  it('counts defensive resistances across the roster', () => {
    const r = rateTeam([{ name: 'steelix', types: ['steel', 'ground'] }]);
    // Steel/Ground resists a large slice of the chart.
    expect(r.defense).toBeGreaterThan(5);
  });

  it('awards a higher grade to a broad, balanced team', () => {
    const broad = rateTeam([
      { name: 'a', types: ['fire'] },
      { name: 'b', types: ['water'] },
      { name: 'c', types: ['grass'] },
      { name: 'd', types: ['electric'] },
      { name: 'e', types: ['ice'] },
      { name: 'f', types: ['fighting'] },
    ]);
    const narrow = rateTeam([{ name: 'a', types: ['normal'] }]);
    expect(broad.score).toBeGreaterThan(narrow.score);
  });

  it('counts the types of chosen damaging moves instead of only STAB', () => {
    const stab = rateTeam([{ name: 'gyarados', types: ['water', 'flying'] }]);
    const withMoves = rateTeam([
      {
        name: 'gyarados',
        types: ['water', 'flying'],
        attackTypes: ['water', 'ground', 'ice'],
      },
    ]);
    expect(stab.coverageGaps).toContain('electric');
    expect(withMoves.coverageGaps).not.toContain('electric'); // Earthquake
    expect(withMoves.coverageGaps).not.toContain('dragon'); // Ice Fang
    expect(withMoves.offense).toBeGreaterThan(stab.offense);
  });

  it('falls back to STAB when no move types are known', () => {
    const a = rateTeam([{ name: 'x', types: ['fire'], attackTypes: [] }]);
    const b = rateTeam([{ name: 'x', types: ['fire'] }]);
    expect(a.offense).toBe(b.offense);
  });

  it('counts immunity abilities as resistances', () => {
    expect(
      analyzeRatedTeam([{ name: 'gengar', types: ['ghost', 'poison'] }]).weaknesses.ground,
    ).toBe(1);
    const levitating = analyzeRatedTeam([
      { name: 'gengar', types: ['ghost', 'poison'], ability: 'levitate' },
    ]);
    expect(levitating.weaknesses.ground).toBe(0);
    expect(levitating.resistances.ground).toBe(1);
  });

  it('shares one gap logic with the coverage panel', () => {
    const team = [{ name: 'x', types: ['fire'] as const, attackTypes: ['fire', 'rock'] as const }];
    expect(rateTeam(team).coverageGaps).toEqual(teamCoverage(team).gaps);
  });

  it('keeps type names in tips as translatable slots', () => {
    const tips = rateTeam([{ name: 'x', types: ['grass'] }]).suggestions;
    const english = tips.map((t) => interpolate(t.text, t.params));
    expect(english).toContain(
      'No super-effective answer to Normal, Fire, Electric. Broaden your attacking types.',
    );
    const gaps = tips.find((t) => t.text.startsWith('No super-effective'))!;
    const german = interpolate(gaps.text, gaps.params, (v) => {
      if (!(v instanceof I18nText)) return String(v);
      return interpolate(v.text, v.params, (w) =>
        w instanceof I18nText ? `de:${w.text}` : String(w),
      );
    });
    expect(german).toContain('de:Normal, de:Fire, de:Electric');
  });
});
