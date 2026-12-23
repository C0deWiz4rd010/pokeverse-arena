import { describe, expect, it } from 'vitest';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { impactOf } from './impact';
import { impactVoice, type VoiceLayer } from './impact-voice';

const voice = (type: PokemonType, effectiveness = 1, crit = false, speed = 1) =>
  impactVoice({
    type,
    speed,
    impact: impactOf({ lost: 20, maxHp: 100, crit, effectiveness, ko: false }),
  });

const loudness = (layers: readonly VoiceLayer[]) => layers.reduce((n, l) => n + l.gain, 0);
const length = (layers: readonly VoiceLayer[]) => Math.max(...layers.map((l) => l.at + l.dur));
const lowestCutoff = (layers: readonly VoiceLayer[]) =>
  Math.min(...layers.filter((l) => l.kind === 'noise').map((l) => l.from));

describe('impactVoice', () => {
  it('voices every type and effect, never too loud', () => {
    for (const type of POKEMON_TYPES)
      for (const effectiveness of [0, 0.5, 1, 2]) {
        const layers = voice(type, effectiveness, true);
        expect(layers.length).toBeGreaterThan(0);
        for (const l of layers) expect(l.gain).toBeLessThanOrEqual(0.35);
      }
  });

  it('sounds different for every type', () => {
    const all = POKEMON_TYPES.map((t) => JSON.stringify(voice(t)));
    expect(new Set(all).size).toBe(POKEMON_TYPES.length);
  });

  it('makes a resisted hit quieter and darker', () => {
    expect(loudness(voice('fire', 0.5))).toBeLessThan(loudness(voice('fire')));
    expect(lowestCutoff(voice('fire', 0.5))).toBeLessThan(lowestCutoff(voice('fire')));
  });

  it('adds a layer for super-effective and critical hits', () => {
    const plain = voice('water').length;
    expect(voice('water', 2).length).toBeGreaterThan(plain);
    expect(voice('water', 1, true).length).toBe(plain + 1);
  });

  it('replaces everything with one thud on an immunity', () => {
    expect(voice('ghost', 0)).toHaveLength(1);
  });

  it('gets shorter at a higher battle speed', () => {
    expect(length(voice('psychic', 1, false, 3))).toBeLessThan(length(voice('psychic')));
  });
});
