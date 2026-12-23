import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { OUTBREAK_POOLS, ensureOutbreak, outbreakOn } from './outbreak';
import { makePartyMon } from './party';
import type { RpgSave } from './rpg-types';
import { defaultSave } from './save';
import { SPECIES_IDS } from './species-ids';
import { rollWild } from './step';

const save = (patch: Partial<RpgSave> = {}): RpgSave => ({
  ...defaultSave('Red', false, 7),
  party: [makePartyMon('charmander', 4, 10, 30)],
  flags: { 'first-battle': true, 'visited:route-1': true, 'visited:route-2': true },
  ...patch,
});
const DAY = '2026-05-02';

describe('mass outbreak', () => {
  it('knows the dex number of every species that can swarm', () => {
    for (const pool of Object.values(OUTBREAK_POOLS)) for (const e of pool) expect(SPECIES_IDS[e.species], e.species).toBeGreaterThan(0);
  });

  it('is chosen once a day on a visited route, the same for the same seed', () => {
    const a = ensureOutbreak(save(), DAY);
    expect(['route-1', 'route-2']).toContain(a.outbreak!.map);
    expect(ensureOutbreak(save(), DAY).outbreak).toEqual(a.outbreak);
    expect(ensureOutbreak(a, DAY)).toBe(a);
    expect(ensureOutbreak(a, '2026-05-01')).toBe(a);
    expect(ensureOutbreak(a, '2026-05-03').outbreak!.day).toBe('2026-05-03');
  });

  it('waits for a party, a first battle and a visited route', () => {
    for (const early of [save({ party: [] }), save({ flags: { 'visited:route-1': true } }), save({ flags: { 'first-battle': true } })]) {
      expect(ensureOutbreak(early, DAY)).toBe(early);
    }
  });

  it('prefers a route with its catch still open in a Nuzlocke run', () => {
    const run = save({ nuzlocke: { usedEncounters: ['route-1'], fallen: [] } });
    for (let d = 10; d < 20; d++) expect(ensureOutbreak(run, `2026-05-${d}`).outbreak!.map).toBe('route-2');
  });

  it('counts only today, on its map, for a species of its pool', () => {
    const s = save({ outbreak: { day: DAY, map: 'route-1', species: 'eevee' } });
    expect(outbreakOn(s, 'route-1', DAY)).toMatchObject({ species: 'eevee', catchRate: 45 });
    expect(outbreakOn(s, 'route-2', DAY)).toBeNull();
    expect(outbreakOn(s, 'route-1', '2026-05-03')).toBeNull();
    expect(outbreakOn(save({ outbreak: { day: DAY, map: 'route-1', species: 'mew' } }), 'route-1', DAY)).toBeNull();
  });

  it('caps the shiny boost of the swarming species at 12', () => {
    const zone = { rate: 1, table: [{ species: 'pidgey', min: 3, max: 3, weight: 1, catchRate: 255 }] };
    const outbreak = { species: 'eevee', catchRate: 45 };
    const chances: number[] = [];
    const rng = new SeededRng(1);
    rng.next = () => 0;
    rng.chance = (p: number) => (chances.push(p), true);
    rollWild(zone, { species: 'eevee', count: 40 }, rng, 12, outbreak);
    rollWild(zone, undefined, rng, 12);
    expect(chances.at(-1)! * 12).toBeCloseTo(chances.filter((p) => p < 0.5)[0]!);
  });
});
