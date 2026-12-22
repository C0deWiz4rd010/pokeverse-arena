import { afterEach, describe, expect, it, vi } from 'vitest';
import shipped from '../../../../public/data/dex-index.json';
import { NATIONAL_DEX_MAX } from '../utils/dex';
import { DEX_INDEX_PATH, fetchDexIndex, parseDexIndex } from './dex-index';

const size = NATIONAL_DEX_MAX;
const file = () => ({
  v: 1,
  types: ['flying', 'normal'],
  names: Array.from({ length: size }, (_, i) => `mon-${i + 1}`),
  t: Array.from({ length: size }, () => [0, 1]),
});

describe('dex index', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('decodes names and types in the app type order', () => {
    const list = parseDexIndex(file());
    expect(list).toHaveLength(size);
    expect(list[0]).toEqual({ name: 'mon-1', types: ['normal', 'flying'] });
  });

  it('rejects broken or incomplete files', () => {
    const broken: unknown[] = [
      null,
      { ...file(), v: 2 },
      { ...file(), names: ['bulbasaur'], t: [[0]] },
      { ...file(), t: [[0]] },
      { ...file(), types: ['flying', 'nope'] },
      { ...file(), names: file().names.map(() => '') },
      { ...file(), t: file().t.map(() => []) },
      { ...file(), t: file().t.map(() => ['0']) },
    ];
    for (const data of broken) expect(() => parseDexIndex(data)).toThrow('format');
  });

  it('fetches the file and reports HTTP errors', async () => {
    const reply = (ok: boolean) =>
      vi.fn(() => Promise.resolve({ ok, status: 404, json: async () => file() }));
    const fetch = reply(true);
    vi.stubGlobal('fetch', fetch);
    expect(await fetchDexIndex()).toHaveLength(size);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toContain(DEX_INDEX_PATH);
    vi.stubGlobal('fetch', reply(false));
    await expect(fetchDexIndex()).rejects.toThrow('404');
  });

  it('ships a valid, complete file', () => {
    const list = parseDexIndex(shipped);
    expect(list.length).toBeGreaterThanOrEqual(1025);
    expect(list[0]).toEqual({ name: 'bulbasaur', types: ['grass', 'poison'] });
    expect(list[5]).toEqual({ name: 'charizard', types: ['fire', 'flying'] });
  });
});
