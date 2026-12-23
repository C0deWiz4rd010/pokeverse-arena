import { describe, expect, it } from 'vitest';
import { OMEN_IDS } from '../engine';
import { generateFloorChoices, type SpireNode } from '../spire';
import { waveSpec } from '../odyssey/odyssey';
import { aceLast, excludedOmens, odysseyOmen, spireBossScript, spireOmen } from './run-rules';

const seed = 'rules-seed';
const nodes = (floor: number, ascension = 0, pacts?: []): SpireNode[] =>
  generateFloorChoices(floor, seed, ascension, 60, pacts && { pacts });

describe('run rules', () => {
  it('leaves runs without a ruleset exactly as before', () => {
    const old = generateFloorChoices(5, seed, 3, 60);
    expect(old[0]!.foe!.omen).toBeUndefined();
    expect(waveSpec(10, seed).boss).toBeUndefined();
    expect(waveSpec(5, seed).omen).toBeUndefined();
  });

  it('lowers a phased guardian by two levels and raises foes under Iron Foes', () => {
    const old = generateFloorChoices(5, seed, 0, 60)[0]!.foe!;
    expect(nodes(5, 0, [])[0]!.foe!.level).toBe(old.level - 2);
    const iron = generateFloorChoices(5, seed, 0, 60, { pacts: ['iron-foes'] })[0]!.foe!;
    expect(iron.level).toBe(old.level + 1);
    expect(waveSpec(10, seed, { pacts: [] }).level).toBe(waveSpec(10, seed).level - 2);
    expect(waveSpec(3, seed, { pacts: ['iron-foes'] }).level).toBe(waveSpec(3, seed).level + 3);
  });

  it('puts omens on elites, and on guardians only from ascension 3 or the second loop', () => {
    expect(nodes(5, 0, [])[0]!.foe!.omen).toBeUndefined();
    expect(OMEN_IDS).toContain(nodes(5, 3, [])[0]!.foe!.omen);
    expect(waveSpec(5, seed, { pacts: [] }).omen).toBeDefined();
    expect(waveSpec(3, seed, { pacts: [] }).omen).toBeUndefined();
    expect(waveSpec(10, seed, { pacts: [] }).omen).toBeUndefined();
    expect(waveSpec(90, seed, { pacts: [] }).omen).toBeDefined();
  });

  it('never draws an omen that a phase or pact cancels', () => {
    expect(excludedOmens('renew', ['unlit-crystal'])).toEqual(['no-healing', 'open-crystals']);
    for (let i = 0; i < 80; i++) {
      const omen = spireOmen(`s${i}`, 3, {
        node: 'elite',
        ascension: 0,
        pacts: ['unlit-crystal'],
      });
      expect(omen).not.toBe('open-crystals');
      expect(
        odysseyOmen(`s${i}`, 90, { kind: 'boss', loop: 1, script: 'renew', pacts: [] }),
      ).not.toBe('no-healing');
    }
  });

  it('picks a repeatable boss script, always renew for a chimera', () => {
    expect(spireBossScript(seed, 5, false)).toBe(spireBossScript(seed, 5, false));
    expect(spireBossScript(seed, 15, true)).toBe('renew');
  });

  it('moves the strongest member to the end', () => {
    const team = [500, 600, 300].map((total) => ({ stats: { hp: total } }));
    expect(aceLast(team).map((m) => m.stats.hp)).toEqual([500, 300, 600]);
  });
});
