import { afterEach, describe, expect, it, vi } from 'vitest';
import shipped from '../../../../public/data/forms.json';
import names from '../../../../public/data/species-names-de.json';
import { FORM_INDEX_PATH, fetchForms, parseForms, type FormEntry } from './form-index';

const file = () => ({
  v: 1,
  types: ['fire'],
  abilities: ['blaze'],
  species: [[6, 'charizard']],
  of: [0, 0],
  id: [6, 10034],
  slug: ['charizard', 'charizard-mega-x'],
  de: ['Glurak', 'Mega-Glurak X'],
  en: ['Charizard', 'Mega Charizard X'],
  kind: [0, 1],
  region: [0, 0],
  battle: [0, 1],
  t: [[0], [0]],
  s: [
    [78, 84, 78, 109, 85, 100],
    [78, 130, 111, 130, 85, 100],
  ],
  a: [[0, 1], []],
  h: [17, 17],
  w: [905, 1105],
});

describe('form index', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('decodes a species with its default form first', () => {
    const [entry] = parseForms(file());
    expect(entry!.base.abilities).toEqual([
      { name: 'blaze', hidden: false },
      { name: 'blaze', hidden: true },
    ]);
    expect(entry!.forms[0]).toMatchObject({ id: 10034, kind: 'mega', battleOnly: true });
  });

  it.each([
    ['v', 2],
    ['types', ['cheese']],
    ['species', [[6, '../x']]],
    ['id', [6, '10034']],
    ['slug', ['charizard']],
    ['de', ['Glurak', '']],
    ['kind', [1, 1]],
    ['t', [[0], []]],
    ['a', [[9], []]],
    ['of', [0, 1]],
  ])('rejects a broken "%s"', (key, value) => {
    expect(() => parseForms({ ...file(), [key]: value })).toThrow('format');
  });

  it('skips what a newer file adds and keeps the rest', () => {
    const f = file();
    const twice = <T>(list: T[]) => [...list, ...list];
    const newer = {
      ...f,
      species: [...f.species, [1026, 'newmon']],
      of: [0, 0, 1, 1, 0],
      id: [...f.id, 1026, 10390, 10401],
      slug: [...f.slug, 'newmon', 'newmon-mega', 'charizard-new'],
      ...Object.fromEntries(
        (['de', 'en', 'kind', 'region', 'battle', 't', 's', 'a', 'h', 'w'] as const).map((key) => [
          key,
          [...twice<unknown>(f[key]), f[key][1]],
        ]),
      ),
    };
    expect(parseForms(newer)).toEqual(parseForms(f));
  });

  it('ships no duplicate, Gigantamax or totem, and names every form in German', () => {
    const forms = parseForms(shipped);
    const german: Record<string, string> = names.forms;
    const signature = (f: FormEntry) =>
      JSON.stringify([f.types, f.stats, f.abilities.map((a) => [a.name, a.hidden])]);
    for (const entry of forms) {
      const all = [entry.base, ...entry.forms];
      expect(new Set(all.map(signature)).size).toBe(all.length);
      for (const form of entry.forms) {
        expect(form.slug).not.toMatch(/-gmax$|-totem/);
        expect(german[form.slug]).toBe(form.de);
      }
    }
    expect(forms.flatMap((e) => e.forms).length).toBeGreaterThanOrEqual(200);
  });

  it('fetches next to the page and reports HTTP errors', async () => {
    const fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal('fetch', fetch);
    await expect(fetchForms()).rejects.toThrow('404');
    expect(String(fetch.mock.calls[0]![0])).toContain(FORM_INDEX_PATH);
  });
});
