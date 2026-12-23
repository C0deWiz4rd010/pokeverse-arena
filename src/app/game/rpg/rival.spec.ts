import { describe, expect, it } from 'vitest';
import { MAPS } from './maps';
import { makePartyMon } from './party';
import { hasLeagueRematch, rematchSetup } from './rematch';
import { rivalStage, rivalTeam, stageMap, starterOf } from './rival';
import { defaultSave } from './save';
import { SPECIES_IDS } from './species-ids';
import type { MapDef, RivalStage, RpgSave, ScriptNode, StarterSpecies } from './rpg-types';

const save = (patch: Partial<RpgSave> = {}, flags: Record<string, boolean> = {}): RpgSave => ({
  ...defaultSave('Red', false, 1),
  ...patch,
  flags: { starter: true, ...flags },
});
const mon = (dex: number) => makePartyMon(`m${dex}`, dex, 5, 20);
const STARTERS: readonly StarterSpecies[] = ['bulbasaur', 'charmander', 'squirtle'];
const STAGES: readonly RivalStage[] = [1, 2, 3, 4, 5];
const rivalOn = (map: MapDef) => map.npcs.find((n) => n.rival);
/** Everything the offer can lead to. */
const actions = (nodes: readonly ScriptNode[]): string[] =>
  nodes.flatMap((n) => {
    if ('choice' in n) return n.options.flatMap((o) => actions(o.then));
    if ('startTrainer' in n) return ['startTrainer'];
    return 'rematch' in n ? ['rematch'] : [];
  });
const says = (nodes: readonly ScriptNode[]) => nodes.flatMap((n) => ('say' in n ? [n.say] : []));

describe('starterOf', () => {
  it('takes the saved partner first', () => {
    expect(starterOf(save({ starter: 'squirtle', party: [mon(4)] }))).toBe('squirtle');
  });

  it('reads the line from an evolved partner in party, box or memorial', () => {
    expect(starterOf(save({ party: [mon(25), mon(6)] }))).toBe('charmander');
    expect(starterOf(save({ box: [mon(8)] }))).toBe('squirtle');
    const fallen = [{ species: 'ivysaur', dexId: 2, level: 20 }];
    expect(starterOf(save({ nuzlocke: { usedEncounters: [], fallen } }))).toBe('bulbasaur');
  });

  it('falls back to what was caught, then to one fixed choice', () => {
    expect(starterOf(save({ caught: [16, 7] }))).toBe('squirtle');
    expect(starterOf(save({ party: [mon(25)] }))).toBe('bulbasaur');
  });
});

describe('the rival’s story', () => {
  it('moves with the badges, the square and the title', () => {
    expect(rivalStage({ ...save(), flags: {} })).toBe(0);
    expect(rivalStage(save())).toBe(1);
    expect(rivalStage(save({}, { 'visited:stonehollow': true }))).toBe(2);
    expect(rivalStage(save({ badges: ['Hive Badge'] }))).toBe(2);
    expect(rivalStage(save({ badges: ['Hive Badge', 'Knuckle Badge'] }))).toBe(3);
    expect(rivalStage(save({ badges: ['Tide Badge'] }))).toBe(4);
    expect(rivalStage(save({ badges: ['Tide Badge'] }, { 'beat-champion': true }))).toBe(5);
  });

  it('counters every partner with a team of real species that grows', () => {
    expect(rivalTeam('bulbasaur', 3).at(-1)).toEqual({ species: 'charmeleon', level: 24 });
    expect(rivalTeam('charmander', 4).map((m) => m.species)).toEqual(['pidgeotto', 'arcanine', 'exeggutor', 'wartortle']);
    expect(rivalTeam('squirtle', 5).at(-1)).toEqual({ species: 'venusaur', level: 40 });
    for (const starter of STARTERS) {
      let before = 0;
      for (const stage of STAGES) {
        const team = rivalTeam(starter, stage);
        for (const m of team) expect(SPECIES_IDS[m.species], m.species).toBeDefined();
        const ace = team.at(-1)!.level;
        expect(ace).toBeGreaterThan(before);
        before = ace;
      }
    }
  });
});

describe('stageMap', () => {
  const town = MAPS['home-town']!;

  it('leaves maps without a rival untouched', () => {
    expect(stageMap(MAPS['lab']!, save())).toBe(MAPS['lab']);
  });

  it('gives the same object for the same staging', () => {
    const first = stageMap(town, save());
    expect(stageMap(town, save({ money: 5, x: 2 }))).toBe(first);
    expect(first.variant).toBeDefined();
  });

  it('shows him only where he is due, and only until he is beaten', () => {
    expect(rivalOn(stageMap(town, save()))?.trainer?.team).toEqual(rivalTeam('bulbasaur', 1));
    expect(rivalOn(stageMap(town, { ...save(), flags: {} }))).toBeUndefined();
    expect(rivalOn(stageMap(MAPS['stonehollow']!, save()))).toBeUndefined();
    const beaten = stageMap(town, save({}, { 'beat-rival-1': true }));
    expect(rivalOn(beaten)).toBeUndefined();
    expect(beaten.variant).not.toBe(stageMap(town, save()).variant);
  });

  it('keeps the square’s old flag for the second meeting', () => {
    const square = MAPS['stonehollow']!;
    const hive = save({ badges: ['Hive Badge'] });
    expect(rivalOn(stageMap(square, hive))?.trainer?.flag).toBe('beat-rival');
    expect(rivalOn(stageMap(square, { ...hive, flags: { starter: true, 'beat-rival': true } }))).toBeUndefined();
  });

  it('counters the saved partner and warns a Nuzlocke', () => {
    const plain = rivalOn(stageMap(town, save({ starter: 'charmander' })))!;
    expect(plain.trainer!.team).toEqual(rivalTeam('charmander', 1));
    expect(says(plain.script)).not.toContain('Careful: in a Nuzlocke run this can cost you partners.');
    const risky = rivalOn(stageMap(town, save({ nuzlocke: { usedEncounters: [], fallen: [] } })))!;
    expect(says(risky.script)).toContain('Careful: in a Nuzlocke run this can cost you partners.');
  });

  it('turns the beaten last rival into the daily rematch only', () => {
    const crater = MAPS['starfall-crater']!;
    const champion = save({ starter: 'squirtle' }, { 'beat-champion': true });
    const first = rivalOn(stageMap(crater, champion))!;
    expect(first.kind).toBe('talk');
    expect(actions(first.script)).toEqual(['startTrainer']);
    expect(first.script[0]).toEqual({ mood: 'sad' });
    expect(first.trainer!.reward).toBe(8000);

    const after = { ...champion, flags: { ...champion.flags, 'beat-rival-5': true } };
    const again = rivalOn(stageMap(crater, after))!;
    expect(actions(again.script)).toEqual(['rematch']);
    expect(hasLeagueRematch(after, again.trainer!)).toBe(true);
    const setup = rematchSetup(after, again.trainer!, '2026-12-23')!;
    expect(setup.team).toEqual(rivalTeam('squirtle', 5).map((m) => ({ ...m, level: m.level + 10 })));
    expect(setup.reward).toBe(6000);
  });
});
