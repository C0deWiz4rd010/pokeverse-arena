import { describe, expect, it } from 'vitest';
import { depthsMapId } from './depths/ids';
import { DEFAULT_RESPAWN, defaultSave, isValidSave, RPG_SAVE_VERSION, sanitizeSave, START } from './save';
import { makePartyMon, healParty } from './party';

describe('rpg save', () => {
  it('builds a valid default save', () => {
    const s = defaultSave('Ash');
    expect(isValidSave(s)).toBe(true);
    expect(s.v).toBe(RPG_SAVE_VERSION);
    expect(s.name).toBe('Ash');
    expect(s.party).toEqual([]);
    expect(s.bag['poke-ball']).toBe(5);
    expect(s.money).toBeGreaterThan(0);
  });

  it('round-trips through JSON', () => {
    const s = defaultSave();
    s.party.push(makePartyMon('bulbasaur', 1, 5, 20));
    const clone = JSON.parse(JSON.stringify(s));
    expect(isValidSave(clone)).toBe(true);
    expect(clone.party[0].species).toBe('bulbasaur');
    expect(clone.party[0].level).toBe(5);
  });

  it('rejects malformed data', () => {
    expect(isValidSave(null)).toBe(false);
    expect(isValidSave({})).toBe(false);
    expect(isValidSave({ map: 'x' })).toBe(false);
  });

  it('heals a party fully', () => {
    const mon = makePartyMon('charmander', 4, 5, 19);
    mon.currentHp = 1;
    mon.status = 'burn';
    const [healed] = healParty([mon]);
    expect(healed!.currentHp).toBe(19);
    expect(healed!.status).toBe('none');
  });
});

describe('sanitizeSave', () => {
  it('passes a healthy save through', () => {
    const s = defaultSave('Ash');
    s.party.push(makePartyMon('bulbasaur', 1, 5, 20));
    const out = sanitizeSave(JSON.parse(JSON.stringify(s)));
    expect(out?.party[0]?.species).toBe('bulbasaur');
    expect(out?.name).toBe('Ash');
  });

  it('drops corrupt Pokemon and repairs out-of-range numbers instead of crashing later', () => {
    const s = JSON.parse(JSON.stringify(defaultSave()));
    s.party = [
      { species: 'pikachu', dexId: 25, level: 500, xp: -4, maxHp: 30, currentHp: 999, status: 'bogus' },
      { species: 'ghost' },
      null,
    ];
    const out = sanitizeSave(s);
    expect(out?.party.length).toBe(1);
    const mon = out?.party[0];
    expect(mon?.level).toBe(100);
    expect(mon?.currentHp).toBe(30);
    expect(mon?.xp).toBe(0);
    expect(mon?.status).toBe('none');
    expect(mon?.uid).toBeTruthy();
  });

  it('keeps a night quest that was completed under the old rule', () => {
    const old = { ...defaultSave(), v: 1, caught: [1, 163] };
    expect(sanitizeSave(old)?.flags['night-catch']).toBe(true);
    expect(sanitizeSave({ ...old, caught: [1] })?.flags['night-catch']).toBeUndefined();
    // From v2 on only a catch at night counts.
    expect(sanitizeSave({ ...old, v: 2 })?.flags['night-catch']).toBeUndefined();
  });

  it('sends the player to the start when the saved map no longer exists', () => {
    const s = JSON.parse(JSON.stringify(defaultSave()));
    s.map = 'deleted-map';
    s.x = 40;
    const out = sanitizeSave(s);
    expect(out?.map).toBe(START.map);
    expect(out?.x).toBe(START.x);
  });

  it('rejects unrecoverable blobs', () => {
    expect(sanitizeSave(null)).toBeNull();
    expect(sanitizeSave({ map: 'home-town' })).toBeNull();
    expect(sanitizeSave('x')).toBeNull();
  });
});

describe('save v3: seeded randomness', () => {
  /** A save as v3.1.8 wrote it, with every optional part in use. */
  const v318 = () => ({
    v: 2,
    created: 1_790_000_000_000,
    name: 'Ash',
    map: 'center',
    x: 4,
    y: 4,
    facing: 'up',
    party: [
      { uid: 'm1', species: 'charmeleon', dexId: 5, nickname: 'Flame', level: 18, xp: 6000, currentHp: 31, maxHp: 52, status: 'burn', heldItem: 'leftovers', shiny: true },
      { uid: 'm2', species: 'pidgey', dexId: 16, level: 7, xp: 400, currentHp: 0, maxHp: 24, status: 'none' },
    ],
    box: [{ uid: 'm3', species: 'zubat', dexId: 41, level: 9, xp: 800, currentHp: 25, maxHp: 25, status: 'none' }],
    bag: { 'poke-ball': 12, potion: 4, 'old-rod': 1, 'exp-share': 1 },
    money: 8420,
    flags: { starter: true, 'first-battle': true, 'beat-bugcatcher': true, 'got-rod': true },
    seen: [5, 16, 41, 19],
    caught: [5, 16, 41],
    badges: ['Hive Badge', 'Boulder Badge'],
    respawn: { map: 'home-town', x: 3, y: 9 },
    appearance: 'girl',
    doorReturn: { map: 'home-town', x: 3, y: 9, facing: 'down' },
    repelSteps: 37,
    nuzlocke: { usedEncounters: ['route-1'], fallen: [{ species: 'rattata', dexId: 19, level: 5 }] },
    combo: { species: 'zubat', count: 4 },
    forage: { day: '2026-12-21', taken: ['route-1:1,4'] },
  });

  it('loads a v3.1.8 save without losing anything', () => {
    const out = sanitizeSave(v318())!;
    const { rng, ...rest } = out;
    expect(rest).toEqual({ ...v318(), v: RPG_SAVE_VERSION });
    expect(rng.draws).toEqual({});
  });

  it('gives an old save the same seed on every load, and another adventure another one', () => {
    const seed = sanitizeSave(v318())!.rng.seed;
    expect(sanitizeSave(v318())!.rng.seed).toBe(seed);
    expect(sanitizeSave({ ...v318(), created: 1_790_000_000_001 })!.rng.seed).not.toBe(seed);
  });

  it('keeps the draw counts and repairs a broken state', () => {
    const s = { ...defaultSave('Ash', false, 99), rng: { seed: 99, draws: { encounter: 3, walk: 8 } } };
    expect(sanitizeSave(JSON.parse(JSON.stringify(s)))!.rng).toEqual(s.rng);
    expect(sanitizeSave({ ...s, rng: { seed: 99, draws: { fish: -2, other: 5 } } })!.rng).toEqual({ seed: 99, draws: {} });
    expect(Number.isInteger(sanitizeSave({ ...s, rng: 'junk' })!.rng.seed)).toBe(true);
  });
});

describe('save v4: individuals', () => {
  /** A save as v3.2.2 wrote it (v3). */
  const v3 = () => ({
    ...defaultSave('Ash', false, 99),
    v: 3,
    party: [{ uid: 'm1', species: 'charmeleon', dexId: 5, level: 18, xp: 6000, currentHp: 31, maxHp: 52, status: 'none' }],
    box: [{ uid: 'm2', species: 'zubat', dexId: 41, level: 9, xp: 800, currentHp: 25, maxHp: 25, status: 'none' }],
    rng: { seed: 99, draws: { encounter: 4, catch: 2 } },
  });

  it('loads a v3 save unchanged; the new fields are filled later', () => {
    const out = sanitizeSave(JSON.parse(JSON.stringify(v3())))!;
    expect(out).toEqual({ ...v3(), created: out.created, v: 4 });
  });

  it('keeps sound individual fields and drops the rest', () => {
    const s = v3();
    Object.assign(s.party[0]!, { moves: ['ember', 'growl'], pp: [99, -1], nature: 'Jolly', ability: 'blaze' });
    Object.assign(s.box[0]!, { moves: ['ember', 'ember'], pp: [1, 1], nature: 'Grumpy', ability: 'nope' });
    const out = sanitizeSave(s)!;
    expect(out.party[0]).toMatchObject({ moves: ['ember', 'growl'], pp: [64, 0], nature: 'Jolly', ability: 'blaze' });
    expect(out.box[0]).toEqual(v3().box[0]);
  });

  it('drops PP that do not match the moves', () => {
    const s = v3();
    Object.assign(s.party[0]!, { moves: ['ember'], pp: [1, 2] });
    expect(sanitizeSave(s)!.party[0]!.pp).toBeUndefined();
    Object.assign(s.party[0]!, { moves: ['Not A Slug'] });
    expect(sanitizeSave(s)!.party[0]!.moves).toBeUndefined();
  });

  it('keeps waiting move questions of Pokémon that are still there', () => {
    const s = { ...v3(), learn: [{ uid: 'm1', move: 'slash' }, { uid: 'gone', move: 'slash' }, 'junk'] };
    expect(sanitizeSave(s)!.learn).toEqual([{ uid: 'm1', move: 'slash' }]);
    expect(sanitizeSave({ ...s, learn: 'junk' })!.learn).toBeUndefined();
  });

  it('gives a healed Pokémon all its PP back', () => {
    const [healed] = healParty([{ ...makePartyMon('charmander', 4, 5, 19), moves: ['ember'], pp: [0] }]);
    expect(healed!.pp).toBeUndefined();
  });
});

describe('camp, garden, boards and depths fields', () => {
  const load = (extra: object) => sanitizeSave({ ...JSON.parse(JSON.stringify(defaultSave('Ash', false, 99))), ...extra })!;
  const run = { seed: 1234, floor: 7, relics: ['lucky-coin'], used: ['3,4'], beaten: 5, shards: 12 };
  const depths = { shards: 3, deepest: 9, best: 40, guardians: 1, runs: 2, lift: 6 };

  it('adds nothing to a save without them', () => {
    const out = load({});
    for (const key of ['camp', 'garden', 'outbreak', 'board', 'depths', 'starter']) expect(out).not.toHaveProperty(key);
  });

  it('keeps sound values as they are', () => {
    const extra = {
      camp: { meal: 'stew', fed: '2026-12-23', played: '2026-12-22' },
      garden: [{ berry: 'oran-berry', readyAt: 5, watered: true }, null, null, { berry: 'leppa-berry', readyAt: 0 }],
      outbreak: { day: '2026-12-23', map: 'route-1', species: 'pidgey' },
      board: { day: '2026-12-23', towns: { 'gym-town': { n: [0, 3, 9], done: [true, false, false] } } },
      starter: 'squirtle',
      depths,
    };
    expect(load(extra)).toMatchObject(extra);
  });

  it('drops junk', () => {
    const bad = load({ camp: 'x', garden: [null, null], outbreak: { day: 'today', map: 'route-1', species: 'pidgey' }, board: { day: 5 }, depths: 7, starter: 'mew' });
    for (const key of ['camp', 'garden', 'outbreak', 'board', 'depths', 'starter']) expect(bad).not.toHaveProperty(key);
    expect(load({ outbreak: { day: '2026-12-23', map: 3, species: 'pidgey' } }).outbreak).toBeUndefined();
    expect(load({ camp: { meal: 'curry', fed: '23.12.', played: '2026-12-23' } }).camp).toEqual({ played: '2026-12-23' });
  });

  it('repairs plots, board entries and depths numbers one by one', () => {
    const out = load({
      garden: [{ berry: 'sitrus-berry', readyAt: 1 }, { berry: 'oran-berry', readyAt: -1 }, { berry: 'oran-berry', readyAt: 'x' }, { berry: 'cheri-berry', readyAt: 2, watered: 1 }],
      board: {
        day: '2026-12-23',
        towns: { 'gym-town': { n: [0, 0, 10], done: [false, false, false] }, mistfall: { n: [1, 1, 1], done: [0, 0, 0] }, nowhere: { n: [0, 0, 0], done: [false, false, false] } },
      },
      depths: { shards: -4, deepest: 1e9, lift: 0, run: { seed: -1, floor: 1 } },
    });
    expect(out.garden).toEqual([null, null, null, { berry: 'cheri-berry', readyAt: 2 }]);
    expect(out.board).toEqual({ day: '2026-12-23', towns: {} });
    expect(out.depths).toEqual({ shards: 0, deepest: 99999, best: 0, guardians: 0, runs: 0, lift: 1 });
  });

  it('clamps friendship and drops what is not a number', () => {
    const mon = makePartyMon('pikachu', 25, 5, 20);
    const out = load({ party: [{ ...mon, happiness: 999 }, { ...mon, happiness: -3 }, { ...mon, happiness: 'lots' }] });
    expect(out.party.map((m) => m.happiness)).toEqual([255, 0, undefined]);
  });

  it('keeps a depths floor only together with its run', () => {
    const map = depthsMapId(run);
    const kept = load({ map, x: 4, y: 4, depths: { ...depths, run: { ...run, relics: ['lucky-coin', 'lucky-coin', 'sand-charm'], offer: ['nope'], used: ['3,4', 'junk'] } } });
    expect(kept).toMatchObject({ map, x: 4, y: 4 });
    expect(kept.depths!.run).toEqual(run);
    for (const extra of [{ map, depths }, { map }, { map: 'depths:zz:1', depths: { ...depths, run } }]) {
      const out = load(extra);
      expect(out).toMatchObject({ map: 'cave', x: 5, y: 2, facing: 'up' });
      expect(out.depths?.run).toBeUndefined();
    }
    expect(load({ map: 'route-1', depths: { ...depths, run } }).depths).toEqual(depths);
  });

  it('never wakes or exits into a depths floor', () => {
    const floor = { map: depthsMapId(run), x: 1, y: 1 };
    const out = load({ respawn: floor, doorReturn: { ...floor, facing: 'down' } });
    expect(out.respawn).toEqual(DEFAULT_RESPAWN);
    expect(out.doorReturn).toBeUndefined();
  });
});
