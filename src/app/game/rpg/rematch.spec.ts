import { describe, expect, it } from 'vitest';
import dex from '../../../../public/data/dex-index.json';
import { MAPS } from './maps';
import { MAX_DEFENCES, REMATCHES, defences, hasLeagueRematch, recordRematchWin, rematchSetup, rewardOpen } from './rematch';
import { defaultSave } from './save';
import { SPECIES_IDS } from './species-ids';
import type { RpgSave, TrainerDef } from './rpg-types';

const trainers = Object.values(MAPS).flatMap((m) => m.npcs.flatMap((n) => (n.trainer ? [n.trainer] : [])));
const trainer = (flag: string): TrainerDef => trainers.find((t) => t.flag === flag)!;
const champion = (flags: Record<string, boolean> = {}): RpgSave => ({
  ...defaultSave('Red', false, 1),
  flags: { 'beat-champion': true, 'beat-gym1': true, ...flags },
});

describe('league rematches', () => {
  it('exist for every leader, the Elite, the Champion and the last rival fight', () => {
    const league = trainers.filter((t) => t.badge || /beat-elite|beat-champion|beat-rival-5/.test(t.flag)).map((t) => t.flag);
    expect(Object.keys(REMATCHES).sort()).toEqual(league.sort());
  });

  it('keeps the daily prize closed when the clock is set back', () => {
    const won = recordRematchWin(champion(), 'beat-rival-5', '2026-12-23').save;
    expect(rewardOpen(won, 'beat-rival-5', '2026-12-22')).toBe(false);
    const again = recordRematchWin(won, 'beat-rival-5', '2026-12-22');
    expect(again.prize).toBeNull();
    expect(rewardOpen(again.save, 'beat-rival-5', '2026-12-23')).toBe(false);
    expect(rewardOpen(again.save, 'beat-rival-5', '2026-12-24')).toBe(true);
  });

  it('field real species in teams of 4–6, stronger than the first fight', () => {
    for (const [flag, spec] of Object.entries(REMATCHES)) {
      expect(spec.team.length, flag).toBeGreaterThanOrEqual(4);
      expect(spec.team.length, flag).toBeLessThanOrEqual(6);
      expect(spec.teraAce, flag).toBeLessThan(spec.team.length);
      for (const m of spec.team) {
        expect(dex.names, m.species).toContain(m.species);
        expect(m.level).toBeGreaterThan(Math.max(...trainer(flag).team.map((t) => t.level)));
        expect(m.level).toBeLessThanOrEqual(100);
      }
    }
  });

  it('knows the dex number of every species the Adventure names', () => {
    for (const [species, id] of Object.entries(SPECIES_IDS)) expect(dex.names[id - 1]).toBe(species);
    const named = Object.values(MAPS).flatMap((m) => [...(m.encounter?.table ?? []), ...(m.fishing?.table ?? [])]);
    for (const e of named) expect(SPECIES_IDS[e.species], e.species).toBeDefined();
  });

  it('is offered only to the Champion, against a beaten leader', () => {
    expect(hasLeagueRematch(champion(), trainer('beat-gym1'))).toBe(true);
    expect(hasLeagueRematch({ ...champion(), flags: { 'beat-gym1': true } }, trainer('beat-gym1'))).toBe(false);
    expect(hasLeagueRematch(champion(), trainer('beat-gym2'))).toBe(false);
  });

  it('pays in full once a day and hands over the prize with it', () => {
    const t = trainer('beat-gym1');
    const save = champion();
    const setup = rematchSetup(save, t, '2026-12-22')!;
    expect(setup).toMatchObject({ reward: 5000, winFlag: 'beat-gym1', elite: { ai: 'elite', teraAce: 4 } });
    const won = recordRematchWin(save, 'beat-gym1', '2026-12-22');
    expect(won.save.bag['ultra-ball']).toBe(3);
    expect(rewardOpen(won.save, 'beat-gym1', '2026-12-22')).toBe(false);
    expect(rematchSetup(won.save, t, '2026-12-22')!.reward).toBe(1250);
    expect(recordRematchWin(won.save, 'beat-gym1', '2026-12-22').prize).toBeNull();
    const next = recordRematchWin(won.save, 'beat-gym1', '2026-12-23');
    expect(next.prize).not.toBeNull();
    expect(Object.keys(next.save.flags).filter((f) => f.startsWith('rematch-day:'))).toEqual(['rematch-day:beat-gym1:2026-12-23']);
  });

  it('grows the Champion with every lost defence, up to a cap', () => {
    let save = champion();
    const level = (s: RpgSave) => rematchSetup(s, trainer('beat-champion'), 'd')!.team![0]!.level;
    const base = level(save);
    for (let i = 0; i < MAX_DEFENCES + 3; i++) save = recordRematchWin(save, 'beat-champion', `d${i}`).save;
    expect(defences(save)).toBe(MAX_DEFENCES);
    expect(level(save)).toBe(base + MAX_DEFENCES * 2);
  });
});
