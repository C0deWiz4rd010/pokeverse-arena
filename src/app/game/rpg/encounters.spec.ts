import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { entriesForTime, rollEncounter } from './encounters';
import { timeBand } from './time';
import { MAPS } from './maps';
import type { EncounterZone } from './rpg-types';

const zone: EncounterZone = {
  rate: 1,
  table: [
    { species: 'pidgey', min: 2, max: 4, weight: 3 },
    { species: 'rattata', min: 3, max: 5, weight: 1 },
  ],
};

describe('rollEncounter', () => {
  it('returns null when the rate gate fails', () => {
    expect(rollEncounter({ ...zone, rate: 0 }, new SeededRng('x'))).toBeNull();
  });

  it('always rolls something at rate 1, within the level band', () => {
    const r = rollEncounter(zone, new SeededRng('a'));
    expect(r).not.toBeNull();
    expect(['pidgey', 'rattata']).toContain(r!.species);
    expect(r!.level).toBeGreaterThanOrEqual(2);
    expect(r!.level).toBeLessThanOrEqual(5);
  });

  it('is deterministic for a seed', () => {
    const a = rollEncounter(zone, new SeededRng('seed'));
    const b = rollEncounter(zone, new SeededRng('seed'));
    expect(a).toEqual(b);
  });
});

describe('time-of-day encounters', () => {
  const timed: EncounterZone = {
    rate: 1,
    table: [
      { species: 'hoothoot', min: 3, max: 5, weight: 1, time: 'night' },
      { species: 'pidgey', min: 3, max: 5, weight: 1, time: 'day' },
      { species: 'rattata', min: 3, max: 5, weight: 1 },
    ],
  };

  it('classifies the clock into day/night bands', () => {
    expect(timeBand(6)).toBe('day');
    expect(timeBand(12)).toBe('day');
    expect(timeBand(19)).toBe('day');
    expect(timeBand(20)).toBe('night');
    expect(timeBand(3)).toBe('night');
  });

  it('filters entries to the active band, keeping untimed ones', () => {
    expect(entriesForTime(timed.table, 'day').map((e) => e.species)).toEqual(['pidgey', 'rattata']);
    expect(entriesForTime(timed.table, 'night').map((e) => e.species)).toEqual(['hoothoot', 'rattata']);
  });

  it('never rolls a night-only species during the day', () => {
    for (let i = 0; i < 30; i++) {
      const r = rollEncounter(timed, new SeededRng('d' + i), 'day');
      expect(r!.species).not.toBe('hoothoot');
    }
  });
});

describe('dawn and dusk', () => {
  const zone: EncounterZone = {
    rate: 1,
    table: [
      { species: 'a', min: 1, max: 1, weight: 1 },
      { species: 'dawn', min: 1, max: 1, weight: 1, time: 'dawn' },
      { species: 'dusk', min: 1, max: 1, weight: 1, time: 'dusk' },
      { species: 'night', min: 1, max: 1, weight: 1, time: 'night' },
    ],
  };
  const at = (hour: number) => entriesForTime(zone.table, hour).map((e) => e.species);

  it('opens the short windows by the clock, on top of day and night', () => {
    expect(at(6)).toEqual(['a', 'dawn']);
    expect(at(12)).toEqual(['a']);
    expect(at(18)).toEqual(['a', 'dusk']);
    expect(at(23)).toEqual(['a', 'night']);
  });

  it('never hides a species in a twilight window alone', () => {
    for (const map of Object.values(MAPS)) {
      for (const table of [map.encounter?.table ?? [], map.fishing?.table ?? []]) {
        for (const e of table) {
          if (e.time !== 'dawn' && e.time !== 'dusk') continue;
          const elsewhere = Object.values(MAPS)
            .flatMap((m) => [...(m.encounter?.table ?? []), ...(m.fishing?.table ?? [])])
            .some((o) => o.species === e.species && o.time !== 'dawn' && o.time !== 'dusk');
          expect(elsewhere, e.species).toBe(true);
        }
      }
    }
  });

  it('has something to meet at every hour wherever there is grass or water', () => {
    for (const map of Object.values(MAPS)) {
      for (const z of [map.encounter, map.fishing]) {
        if (!z) continue;
        for (let h = 0; h < 24; h++) expect(entriesForTime(z.table, h).length, `${map.id} ${h}`).toBeGreaterThan(0);
      }
    }
  });
});
