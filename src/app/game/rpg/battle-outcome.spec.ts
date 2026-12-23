import { describe, expect, it } from 'vitest';
import { RUN_OVER_FLAG, addCatch, buryParty, evolveMon, healAtCenter, openCheckpoint, rematchOf, whiteout, wipeVerdict } from './battle-outcome';
import { freshNuzlocke } from './nuzlocke';
import { makePartyMon } from './party';
import { NIGHT_CATCH_FLAG } from './quests';
import { defaultSave } from './save';

const mon = (hp = 20) => ({ ...makePartyMon('pikachu', 25, 10, 20), currentHp: hp });

describe('rpg battle outcome', () => {
  it('spends a route catch once in a Nuzlocke, never on trainers', () => {
    const s = { ...defaultSave('Red', true), map: 'route-1' };
    const wild = { kind: 'wild' as const, foeSpecies: 'pidgey', foeLevel: 3, foeCatchRate: 255 };
    expect(openCheckpoint(s, { ...wild, kind: 'trainer' }).save.nuzlocke!.usedEncounters).toEqual([]);
    const first = openCheckpoint(s, wild);
    expect(first.catchAllowed).toBe(true);
    expect(openCheckpoint(first.save, wild).catchAllowed).toBe(false);
    expect(first.save.battle!.setup).toBe(wild);
  });

  it('shares one Nuzlocke catch among five Depths floors', () => {
    const wild = { kind: 'wild' as const, foeSpecies: 'zubat', foeLevel: 40, foeCatchRate: 255 };
    const first = openCheckpoint({ ...defaultSave('Red', true), map: 'depths:a:1' }, wild);
    expect(first.save.nuzlocke!.usedEncounters).toEqual(['depths:zone:1']);
    expect(openCheckpoint({ ...first.save, map: 'depths:a:5' }, wild).catchAllowed).toBe(false);
    expect(openCheckpoint({ ...first.save, map: 'depths:a:6' }, wild).catchAllowed).toBe(true);
  });

  it('ends a camp meal at the Center and on a wipe, keeping the day’s claims', () => {
    const camp = { meal: 'stew' as const, fed: '2026-12-23', played: '2026-12-23' };
    const s = { ...defaultSave(), party: [mon(0)], camp };
    const claims = { fed: camp.fed, played: camp.played };
    expect(healAtCenter(s).camp).toEqual(claims);
    expect(whiteout(s).camp).toEqual(claims);
    expect(s.camp).toEqual(camp);
    expect(healAtCenter(defaultSave())).not.toHaveProperty('camp');
  });

  it('decides what a loaded save needs', () => {
    const s = defaultSave();
    expect(wipeVerdict(s)).toBe('none');
    expect(wipeVerdict({ ...s, party: [mon(0)] })).toBe('whiteout');
    expect(wipeVerdict({ ...s, party: [mon(0)], nuzlocke: freshNuzlocke() })).toBe('bury');
    expect(wipeVerdict({ ...s, flags: { starter: true } })).toBe('choose-starter');
    expect(wipeVerdict({ ...s, flags: { starter: true }, box: [mon()] })).toBe('refill');
    expect(wipeVerdict({ ...s, flags: { [RUN_OVER_FLAG]: true } })).toBe('run-over');
  });

  it('marks the run over with the last burial', () => {
    const s = { ...defaultSave(), nuzlocke: freshNuzlocke() };
    const r = buryParty(s, [mon(0)]);
    expect(r.survivors).toEqual([]);
    expect(r.save.flags[RUN_OVER_FLAG]).toBe(true);
    expect(buryParty(s, [mon(), mon(0)]).save.flags[RUN_OVER_FLAG]).toBeUndefined();
  });

  it('wakes a wiped party at the respawn point', () => {
    const out = whiteout({ ...defaultSave(), party: [mon(0)], map: 'route-1' });
    expect(out.map).toBe('home-town');
    expect(out.party[0]!.currentHp).toBe(20);
  });

  it('keeps the respawn point outdoors', () => {
    const s = { ...defaultSave(), map: 'center', doorReturn: { map: 'sunreach', x: 3, y: 4, facing: 'down' as const } };
    expect(healAtCenter(s).respawn).toEqual({ map: 'sunreach', x: 3, y: 4 });
    expect(healAtCenter({ ...s, doorReturn: undefined }).respawn).toEqual(s.respawn);
  });

  it('counts a nocturnal catch only at night', () => {
    const zubat = makePartyMon('zubat', 41, 8, 20);
    expect(addCatch(defaultSave(), zubat, 'day').save.flags[NIGHT_CATCH_FLAG]).toBeUndefined();
    const night = addCatch(defaultSave(), zubat, 'night');
    expect(night.save.flags[NIGHT_CATCH_FLAG]).toBe(true);
    expect(night.save.caught).toEqual([41]);
    expect(night.where).toBe('party');
  });

  it('halves a rematch and drops badge and epilogue', () => {
    const t = { name: 'a', team: [], reward: 15, intro: 'i', defeat: 'd', flag: 'f', badge: 'b', ending: 'e' };
    expect(rematchOf(t)).toMatchObject({ reward: 10, badge: undefined, ending: undefined });
  });

  it('evolves only a partner that is still in the party', () => {
    const m = mon(10);
    const s = { ...defaultSave(), party: [m] };
    expect(evolveMon(s, m.uid, 'raichu', 26, 60)!.party[0]!.currentHp).toBe(30);
    expect(evolveMon(s, 'gone', 'raichu', 26, 60)).toBeNull();
  });
});
