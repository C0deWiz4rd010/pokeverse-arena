import { afterEach, describe, expect, it, vi } from 'vitest';
import dexFile from '../../../../public/data/dex-index.json';
import { readTeamText } from '../../game/team/team-import';
import { parseDexIndex } from './dex-index';
import { TEAM_DATA_PATH, fetchTeamData, parseTeamData } from './team-data';
import { shippedTeamData, shippedTeamFile } from './team-data.testing';

const dex = parseDexIndex(dexFile);

describe('team data', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ships a complete file that fits the dex index', () => {
    const data = shippedTeamData();
    expect(data.species).toHaveLength(1025);
    expect(data.species[644]).toBe('landorus');
    expect(data.pokemon[644]).toBe('landorus-incarnate');
    expect(data.types[5]).toEqual(['fire', 'flying']);
    expect(data.forms.find((f) => f.slug === 'charizard-mega-x')).toEqual({
      id: 10034,
      slug: 'charizard-mega-x',
      speciesId: 6,
      types: ['fire', 'dragon'],
    });
    expect(data.moves).toContainEqual([85, 'thunderbolt']);
    expect(data.abilities).toContainEqual([9, 'static']);
  });

  it('rejects broken or incomplete files', () => {
    const file = shippedTeamFile;
    const broken: unknown[] = [
      null,
      [],
      { ...file, v: 2 },
      { ...file, types: ['nope'] },
      { ...file, species: file.species.slice(1) },
      { ...file, species: [...file.species.slice(1), 'Not a slug'] },
      { ...file, forms: [] },
      { ...file, forms: [[10001, 'deoxys-attack', 386, [99]]] },
      { ...file, forms: [[10001, 'deoxys-attack', 9999, [0]]] },
      { ...file, moves: [['85', 'thunderbolt']] },
      { ...file, moves: [[85, '../../x']] },
      { ...file, abilities: undefined },
    ];
    for (const raw of broken) expect(() => parseTeamData(raw, dex)).toThrow('format');
  });

  it('leaves out Pokémon of a newer file that a save cannot hold', () => {
    const file = {
      ...shippedTeamFile,
      species: [...shippedTeamFile.species, 'newmon'],
      forms: [
        ...shippedTeamFile.forms,
        [10399, 'newmon-mega', 1026, [0]],
        [10401, 'pikachu-new', 25, [0]],
      ],
    };
    const data = parseTeamData(file, [...dex, { name: 'newmon', types: ['fire'] }]);
    expect(data).toEqual(shippedTeamData());
    expect(readTeamText('Newmon', data)).toEqual({ ok: false, error: 'no-team' });
  });

  it('forgets a failed load and keeps a good one', async () => {
    const reply = (ok: boolean) =>
      vi.fn((url: URL) =>
        Promise.resolve({
          ok: ok || !String(url).includes(TEAM_DATA_PATH),
          status: 404,
          json: async () => (String(url).includes(TEAM_DATA_PATH) ? shippedTeamFile : dexFile),
        }),
      );
    vi.stubGlobal('fetch', reply(false));
    await expect(fetchTeamData()).rejects.toThrow('404');
    vi.stubGlobal('fetch', reply(true));
    const data = await fetchTeamData();
    const again = reply(true);
    vi.stubGlobal('fetch', again);
    expect(await fetchTeamData()).toBe(data);
    expect(again).not.toHaveBeenCalled();
  });
});
