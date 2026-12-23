import { afterEach, describe, expect, it, vi } from 'vitest';
import dex from '../../../../public/data/dex-index.json';
import shipped from '../../../../public/data/traits.json';
import { NATIONAL_DEX_MAX } from '../utils/dex';
import { parseDexIndex } from './dex-index';
import { TRAIT_INDEX_PATH, fetchTraits, parseTraits } from './trait-index';

const size = NATIONAL_DEX_MAX;
const all = <T>(value: T) => Array.from({ length: size }, () => value);
const file = () => ({
  v: 1,
  types: ['flying', 'normal'],
  colors: ['red'],
  shapes: ['ball'],
  eggGroups: ['monster', 'bug'],
  growths: ['slow'],
  names: Array.from({ length: size }, (_, i) => `mon-${i + 1}`),
  t: all([0, 1]),
  color: all(0),
  shape: all(0),
  egg: all([1]),
  growth: all(0),
  gender: all(-1),
  hatch: all(20),
  capture: all(45),
  flags: all(5),
  from: all(0),
  chain: all(1),
  pal: all(0),
  height: all(7),
  weight: all(69),
  stats: all([1, 2, 3, 4, 5, 6]),
});

describe('trait index', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('decodes words, flags and the "none" zeros', () => {
    expect(parseTraits(file())[1]).toEqual({
      id: 2,
      name: 'mon-2',
      types: ['normal', 'flying'],
      color: 'red',
      shape: 'ball',
      eggGroups: ['bug'],
      growth: 'slow',
      genderRate: -1,
      hatch: 20,
      capture: 45,
      legendary: true,
      mythical: false,
      baby: true,
      evolvesFrom: null,
      chain: 1,
      palPark: null,
      height: 7,
      weight: 69,
      stats: [1, 2, 3, 4, 5, 6],
    });
  });

  it('rejects broken or incomplete files', () => {
    const broken: unknown[] = [
      null,
      { ...file(), v: 2 },
      { ...file(), names: ['bulbasaur'] },
      { ...file(), color: [0] },
      { ...file(), color: all(1) },
      { ...file(), types: ['flying', 'nope'] },
      { ...file(), egg: all([]) },
      { ...file(), gender: all(-2) },
      { ...file(), height: all('7') },
      { ...file(), from: all(size + 1) },
      { ...file(), stats: all([1, 2, 3]) },
    ];
    for (const data of broken) expect(() => parseTraits(data)).toThrow('format');
  });

  it('fetches the file and reports HTTP errors', async () => {
    const reply = (ok: boolean) =>
      vi.fn(() => Promise.resolve({ ok, status: 404, json: async () => file() }));
    const fetch = reply(true);
    vi.stubGlobal('fetch', fetch);
    expect(await fetchTraits()).toHaveLength(size);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(TRAIT_INDEX_PATH);
    vi.stubGlobal('fetch', reply(false));
    await expect(fetchTraits()).rejects.toThrow('404');
  });

  it('ships a complete file that agrees with the Pokédex index', () => {
    const traits = parseTraits(shipped);
    expect(traits.map(({ name, types }) => ({ name, types }))).toEqual(parseDexIndex(dex));
    expect(traits[0]).toMatchObject({
      color: 'green',
      eggGroups: ['monster', 'plant'],
      evolvesFrom: null,
      stats: [45, 49, 49, 65, 65, 45],
    });
    expect(traits[1]?.evolvesFrom).toBe(1);
    expect(traits[1]?.chain).toBe(traits[0]?.chain);
    expect(traits[149]).toMatchObject({ name: 'mewtwo', legendary: true, genderRate: -1 });
  });
});
