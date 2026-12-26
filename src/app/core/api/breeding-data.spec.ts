import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import shipped from '../../../../public/data/breeding.json';
import names from '../../../../public/data/species-names-de.json';
import traitFile from '../../../../public/data/traits.json';
import { BREEDING_LOADER, BREEDING_PATH, fetchBreeding, parseBreeding } from './breeding-data';
import { parseTraits } from './trait-index';

const traits = parseTraits(traitFile);
/** Pikachu and Togetic, small. */
const file = (over: object = {}) => ({
  v: 1,
  moves: [
    [273, 'wish'],
    [217, 'present'],
    [9, 'thunder-punch'],
  ],
  ids: [25, 176],
  egg: [
    [0, 1],
    [1, 2],
  ],
  level: [[2], [0]],
  ...over,
});

describe('breeding data', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('joins the moves of a line with its traits', () => {
    const { lines, slug } = parseBreeding(file(), traits);
    expect([...slug]).toEqual([
      [273, 'wish'],
      [217, 'present'],
      [9, 'thunder-punch'],
    ]);
    const [pikachu, togetic] = [lines.get(25)!, lines.get(176)!];
    expect(pikachu).toEqual({
      dex: 25,
      groups: ['ground', 'fairy'],
      mask: pikachu.mask,
      rate: 4,
      hatch: 1,
      egg: new Set([273, 217]),
      level: new Set([9]),
    });
    expect(togetic).toMatchObject({ groups: ['flying', 'fairy'], rate: 1, level: new Set([273]) });
  });

  const weeks = (hatch: number) =>
    parseBreeding(
      file(),
      traits.map((trait) => (trait.id === 25 ? { ...trait, hatch } : trait)),
    ).lines.get(25)!.hatch;
  it.each([
    [5, 1],
    [15, 1],
    [16, 2],
    [25, 2],
    [26, 3],
    [40, 3],
    [41, 4],
    [120, 4],
  ])('turns the hatch counter %i into %i weeks', (counter, expected) => {
    expect(weeks(counter)).toBe(expected);
  });

  const moves = (first: unknown) => file({ moves: [first, [217, 'present'], [9, 'fire-punch']] });
  const egg = (first: unknown) => file({ egg: [first, [1, 2]] });
  it.each<[string, unknown]>([
    ['nothing', null],
    ['a text', 'breeding'],
    ['a newer version', file({ v: 2 })],
    ['no moves', file({ moves: undefined })],
    ['an empty list of moves', file({ moves: [], egg: [[], []], level: [[], []] })],
    ['a move without a name', moves([273])],
    ['a move with an empty name', moves([273, ''])],
    ['a move id that is a text', moves(['273', 'wish'])],
    ['a move twice', moves([217, 'wish'])],
    ['no lines', file({ ids: [], egg: [], level: [] })],
    ['a line twice', file({ ids: [25, 25] })],
    ['a line that does not exist', file({ ids: [25, 1026] })],
    ['a broken line', file({ ids: [25, 1.5] })],
    ['a baby, which lays no eggs', file({ ids: [25, 172] })],
    ['Ditto as a line', file({ ids: [25, 132] })],
    ['a line without its egg moves', file({ egg: [[0, 1]] })],
    ['a line without its level moves', file({ level: [[2], [0], []] })],
    ['a position behind the last move', egg([0, 3])],
    ['a position below 0', egg([-1])],
    ['a position twice', egg([0, 0])],
    ['egg moves that are no list', egg(0)],
    ['a move both by egg and by level', egg([0, 2])],
  ])('refuses %s', (_, data) => {
    expect(() => parseBreeding(data, traits)).toThrow('format');
  });

  it('refuses traits that do not belong to it', () => {
    expect(() => parseBreeding(file(), [])).toThrow('format');
    const odd = traits.map((trait) => (trait.id === 25 ? { ...trait, genderRate: 9 } : trait));
    expect(() => parseBreeding(file(), odd)).toThrow('format');
  });

  it('is fetched once asked for, and reports HTTP errors', async () => {
    const reply = (ok: boolean) =>
      vi.fn(() => Promise.resolve({ ok, status: 404, json: async () => file() }));
    const fetch = reply(true);
    vi.stubGlobal('fetch', fetch);
    const load = TestBed.inject(BREEDING_LOADER);
    expect(load).toBe(fetchBreeding);
    expect((await load(traits)).lines.size).toBe(2);
    expect(fetch.mock.calls.map((call) => String((call as unknown[])[0]))).toEqual([
      new URL(BREEDING_PATH, document.baseURI).href,
    ]);
    vi.stubGlobal('fetch', reply(false));
    await expect(load(traits)).rejects.toThrow('404');
  });

  describe('shipped file', () => {
    const { lines, slug } = parseBreeding(shipped, traits);
    const all = [...lines.values()];
    const count = (list: readonly unknown[]) => list.length;

    it('has the size the rules were tuned with, give or take 3 percent', () => {
      const near = (n: number, expected: number) =>
        expect(Math.abs(n - expected), `${n} instead of ${expected}`).toBeLessThanOrEqual(
          expected * 0.03,
        );
      near(lines.size, 418);
      near(slug.size, 442);
      near(count(all.flatMap((line) => [...line.egg])), 3576);
      near(count(all.flatMap((line) => [...line.level])), 5096);
      near(count(all.filter((line) => line.hatch === 1)), 80);
      near(count(all.filter((line) => line.hatch === 2)), 290);
      near(count(all.filter((line) => line.groups.length === 2)), 131);
    });

    it('has every breedable family once, by its first stage with eggs', () => {
      const breeds = (id: number) =>
        !traits[id - 1]!.eggGroups.some((group) => group === 'no-eggs' || group === 'ditto');
      const first = (id: number): number => {
        const from = traits[id - 1]!.evolvesFrom;
        return from && breeds(from) ? first(from) : id;
      };
      const expected = traits
        .filter(({ id }) => breeds(id))
        .map(({ id }) => first(id))
        .filter((id) => !traits[id - 1]!.legendary && !traits[id - 1]!.mythical);
      expect([...lines.keys()]).toEqual([...new Set(expected)].sort((a, b) => a - b));
      // Pikachu, not Pichu; three lines for Tyrogue; no Phione and no Manaphy.
      expect([25, 106, 107, 237].every((id) => lines.has(id))).toBe(true);
      expect([172, 26, 236, 132, 489, 490].some((id) => lines.has(id))).toBe(false);
    });

    it('has a German name for every move, and only moves that some child inherits', () => {
      const german = names.moves as Readonly<Record<string, string>>;
      expect([...slug.values()].filter((name) => !german[name])).toEqual([]);
      const inherited = new Set(all.flatMap((line) => [...line.egg]));
      expect([...slug.keys()].filter((id) => !inherited.has(id))).toEqual([]);
    });

    it('finds the egg moves that are filed under the baby', () => {
      const wish = [...slug].find(([, name]) => name === 'wish')![0];
      expect(lines.get(25)!.egg.has(wish)).toBe(true);
      expect(lines.get(133)!.egg.has(wish)).toBe(true);
      expect(lines.get(176)!.level.has(wish)).toBe(true);
    });

    it('gives two lines a common bit exactly when they share a group', () => {
      const wrong = all.flatMap((a) =>
        all.filter(
          (b) => ((a.mask & b.mask) !== 0) !== a.groups.some((group) => b.groups.includes(group)),
        ),
      );
      expect(wrong).toEqual([]);
    });
  });
});
