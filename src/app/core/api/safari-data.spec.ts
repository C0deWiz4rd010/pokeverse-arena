import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import alola from '../../../../public/data/safari/alola.json';
import galar from '../../../../public/data/safari/galar.json';
import hoenn from '../../../../public/data/safari/hoenn.json';
import johto from '../../../../public/data/safari/johto.json';
import kalos from '../../../../public/data/safari/kalos.json';
import kanto from '../../../../public/data/safari/kanto.json';
import sinnoh from '../../../../public/data/safari/sinnoh.json';
import unova from '../../../../public/data/safari/unova.json';
import traitFile from '../../../../public/data/traits.json';
import type { RegionId, Way } from '../../game/modes/safari/types';
import { SAFARI_LOADER, fetchSafariRegion, isKept, parseSafariRegion } from './safari-data';
import { parseTraits } from './trait-index';

const SHIPPED: Record<RegionId, unknown> = {
  kanto,
  johto,
  hoenn,
  sinnoh,
  unova,
  kalos,
  alola,
  galar,
};
const WAYS: readonly Way[] = ['foot', 'rod', 'surf'];
const shipped = () =>
  Object.entries(SHIPPED).map(([id, raw]) => parseSafariRegion(raw, id as RegionId));

const area = (id: number, over: object = {}) => ({
  id,
  loc: id,
  en: `Route ${id}`,
  de: `Route ${id}`,
  game: 'crystal',
  place: 'field',
  foot: [
    [16, 700, 2, 4],
    [19, 300, 3, 3],
  ],
  rod: [],
  surf: [],
  ...over,
});
const file = (over: object = {}) => ({
  v: 1,
  games: { crystal: ['Crystal', 'Kristall'] },
  areas: [area(1), area(2), area(3)],
  ...over,
});
/** The file with one area that differs. */
const withArea = (over: object) => file({ areas: [area(1), area(2), area(3, over)] });

describe('safari data', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('decodes areas, ways and game names', () => {
    const region = parseSafariRegion(withArea({ place: 'cave' }), 'johto');
    expect(region.id).toBe('johto');
    expect(region.games).toEqual({ crystal: ['Crystal', 'Kristall'] });
    expect(region.areas[2]).toEqual({
      id: 3,
      loc: 3,
      en: 'Route 3',
      de: 'Route 3',
      game: 'crystal',
      place: 'cave',
      ways: {
        foot: [
          [16, 700, 2, 4],
          [19, 300, 3, 3],
        ],
        rod: [],
        surf: [],
      },
    });
  });

  const spots = (first: unknown) => withArea({ foot: [first, [19, 300, 3, 3]] });
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a newer version', file({ v: 2 })],
    ['no games', file({ games: undefined })],
    ['a game without a German name', file({ games: { crystal: ['Crystal'] } })],
    ['no areas', file({ areas: undefined })],
    ['too few places for a run', file({ areas: [area(1), area(2), area(3, { loc: 2 })] })],
    ['an area twice', file({ areas: [area(1), area(2), area(3), area(3, { loc: 4 })] })],
    ['an area that is not an object', file({ areas: [area(1), area(2), area(3), 7] })],
    ['an empty name', withArea({ de: '' })],
    ['an unknown game', withArea({ game: 'gold' })],
    ['a game named like a built-in property', withArea({ game: 'constructor' })],
    ['an unknown backdrop', withArea({ place: 'moon' })],
    ['a missing way', withArea({ surf: undefined })],
    ['no way at all', withArea({ foot: [] })],
    ['a way with one species', withArea({ rod: [[129, 1000, 10, 10]] })],
    ['a species twice', spots([19, 700, 2, 4])],
    ['a species that does not exist', spots([1026, 700, 2, 4])],
    ['a weight of 0', spots([16, 0, 2, 4])],
    ['a broken weight', spots([16, 0.5, 2, 4])],
    ['levels the wrong way round', spots([16, 700, 4, 2])],
    ['a level above 100', spots([16, 700, 2, 101])],
    ['a short entry', spots([16, 700, 2])],
    ['a long entry', spots([16, 700, 2, 4, 1])],
  ])('refuses %s', (_, data) => {
    expect(() => parseSafariRegion(data, 'johto')).toThrow('format');
  });

  it('fetches only the asked region and reports HTTP errors', async () => {
    const reply = (ok: boolean) =>
      vi.fn(() => Promise.resolve({ ok, status: 404, json: async () => file() }));
    const fetch = reply(true);
    vi.stubGlobal('fetch', fetch);
    const load = TestBed.inject(SAFARI_LOADER);
    expect(load).toBe(fetchSafariRegion);
    expect((await load('johto')).id).toBe('johto');
    expect(fetch.mock.calls.map((call) => String((call as unknown[])[0]))).toEqual([
      new URL('data/safari/johto.json', document.baseURI).href,
    ]);
    vi.stubGlobal('fetch', reply(false));
    await expect(load('johto')).rejects.toThrow('404');
  });

  it('knows which regions the service worker keeps', async () => {
    vi.stubGlobal('caches', undefined);
    expect(await isKept('johto')).toBe(false);

    const kept = new URL('data/safari/johto.json', document.baseURI).href;
    vi.stubGlobal('caches', { match: async (url: string) => (url === kept ? {} : undefined) });
    expect(await isKept('johto')).toBe(true);
    expect(await isKept('kanto')).toBe(false);

    vi.stubGlobal('caches', { match: () => Promise.reject(new Error('blocked')) });
    expect(await isKept('johto')).toBe(false);
  });

  describe('shipped files', () => {
    it('all parse, with enough areas for every region', () => {
      const regions = shipped();
      for (const { id, areas } of regions) expect(areas.length, id).toBeGreaterThanOrEqual(15);
      const total = regions.reduce((n, { areas }) => n + areas.length, 0);
      expect(total).toBeGreaterThanOrEqual(380);
      expect(total).toBeLessThanOrEqual(400);
    });

    it('only name species with traits, at least 8 per area, the most common first', () => {
      const known = new Set(parseTraits(traitFile).map(({ id }) => id));
      const wrong = shipped().flatMap(({ areas }) =>
        areas.filter(({ ways }) => {
          const ids = new Set(WAYS.flatMap((way) => ways[way].map(([id]) => id)));
          const sorted = WAYS.every((way) =>
            ways[way].every(([, weight], i, all) => !i || weight <= all[i - 1]![1]),
          );
          return ids.size < 8 || !sorted || [...ids].some((id) => !known.has(id));
        }),
      );
      expect(wrong).toEqual([]);
    });

    it('have weights of about 1000 per way', () => {
      for (const { areas } of shipped()) {
        for (const { id, ways } of areas) {
          for (const way of WAYS.filter((w) => ways[w].length)) {
            const sum = ways[way].reduce((n, [, weight]) => n + weight, 0);
            expect(Math.abs(sum - 1000), `${id} ${way}`).toBeLessThanOrEqual(10);
          }
        }
      }
    });

    it('have tidy names, none of them twice in a region', () => {
      const foreign = /\b(outside|inside|entrance|floor|top|room|main|area|unknown|B?\d+F)\b/i;
      for (const { id, areas } of shipped()) {
        const en = areas.map((a) => a.en);
        const de = areas.map((a) => a.de);
        expect(new Set(en).size, id).toBe(en.length);
        expect(new Set(de).size, id).toBe(de.length);
        expect(de.filter((name) => foreign.test(name))).toEqual([]);
        expect(en.filter((name) => /unknown|(?<!Victory )Road \d/i.test(name))).toEqual([]);
      }
    });

    it('tell fields and caves apart', () => {
      const place = new Map(shipped().flatMap(({ areas }) => areas.map((a) => [a.id, a.place])));
      // Dark Cave, Seafoam Islands, Victory Road; top of Mount Silver, outside Stark Mountain, Route 30.
      expect([254, 258, 382].map((id) => place.get(id))).toEqual(['cave', 'cave', 'cave']);
      expect([273, 57, 187].map((id) => place.get(id))).toEqual(['field', 'field', 'field']);
      expect([...place.values()].filter((p) => p === 'cave')).toHaveLength(90);
    });
  });
});
