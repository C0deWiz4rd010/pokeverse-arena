import { afterEach, describe, expect, it, vi } from 'vitest';
import flavorDe from '../../../../public/data/flavor-de.json';
import flavorEn from '../../../../public/data/flavor-en.json';
import genusDe from '../../../../public/data/genus-de.json';
import genusEn from '../../../../public/data/genus-en.json';
import { NATIONAL_DEX_MAX } from '../utils/dex';
import { fetchDexTexts, parseDexText } from './dex-texts';

const file = () => ({ v: 1, text: Array.from({ length: NATIONAL_DEX_MAX }, () => '') });

describe('dex texts', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('rejects broken or incomplete files', () => {
    const broken: unknown[] = [
      null,
      { ...file(), v: 2 },
      { v: 1, text: ['one'] },
      { v: 1, text: file().text.map(() => 1) },
    ];
    for (const data of broken) expect(() => parseDexText(data)).toThrow('format');
  });

  it('fetches only the asked language and reports HTTP errors', async () => {
    const reply = (ok: boolean) =>
      vi.fn(() => Promise.resolve({ ok, status: 404, json: async () => file() }));
    const fetch = reply(true);
    vi.stubGlobal('fetch', fetch);
    const texts = await fetchDexTexts('de');
    expect(texts.genus).toHaveLength(NATIONAL_DEX_MAX);
    const urls = fetch.mock.calls.map((call) => String((call as unknown[])[0]));
    expect(urls.map((url) => url.split('/').pop()).sort()).toEqual([
      'flavor-de.json',
      'genus-de.json',
    ]);
    vi.stubGlobal('fetch', reply(false));
    await expect(fetchDexTexts('en')).rejects.toThrow('404');
  });

  it('ships complete, tidy files', () => {
    for (const data of [genusEn, genusDe, flavorEn, flavorDe]) {
      const text = parseDexText(data);
      expect(text.filter((entry) => !entry)).toEqual([]);
      // Line breaks, form feeds and soft hyphens of the games are gone.
      expect(text.filter((entry) => /[\u00ad\n\f]| {2}/.test(entry))).toEqual([]);
      // No word is left split ("boiled- down"); "hin- und her" is meant that way.
      const split = /\p{L}- (?!(?:and|or|und|oder|bzw|wie|als|sowie|noch|bis)\b)\p{L}/u;
      expect(text.filter((entry) => split.test(entry))).toEqual([]);
    }
    expect(genusEn.text[0]).toBe('Seed Pokémon');
    expect(genusDe.text[0]).toBe('Samen-Pokémon');
  });
});
