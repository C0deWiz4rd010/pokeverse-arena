import traitFile from '../../../../../public/data/traits.json';
import { parseTraits } from '../../../core/api/trait-index';
import { FAMOUS, FAMOUS_NAMES, poolMaxId } from './famous';
import {
  canCheck,
  correctPlaces,
  drawLineup,
  freePlace,
  isFairLineup,
  lineupKey,
  lineupSorted,
  lineupValue,
  lockedPlaces,
  moveCard,
} from './lineup';
import { DAYBOOK_EPOCH, daybookAnswers, daybookSeed } from './seed';
import type { LineupState } from './types';

const traits = parseTraits(traitFile);
const mon = (id: number) => traits[id - 1]!;
const dayAt = (n: number) =>
  new Date(Date.parse(DAYBOOK_EPOCH) + n * 86_400_000).toISOString().slice(0, 10);
const takenOn = (day: string) => {
  const { dossier, cry } = daybookAnswers(day, traits);
  return new Set([mon(dossier).chain, mon(cry).chain]);
};

describe('famous species', () => {
  it('names only species of the traits, each once', () => {
    const names = new Set(traits.map((t) => t.name));
    expect(FAMOUS_NAMES.filter((name) => !names.has(name))).toEqual([]);
    expect(FAMOUS.size).toBe(FAMOUS_NAMES.length);
    expect(FAMOUS.size).toBe(445);
  });
});

describe('drawLineup', () => {
  it('gives every day of a year a fair lineup without ties or used families', () => {
    for (let n = 0; n < 365; n++) {
      const day = dayAt(n);
      const taken = takenOn(day);
      const { key, ids, order } = drawLineup(daybookSeed(day), day, traits, taken);
      const mons = ids.map(mon);
      expect(key).toBe(lineupKey(day));
      expect(order).toEqual(ids);
      expect(isFairLineup(mons, key)).toBe(true);
      expect(new Set(mons.map((m) => lineupValue(m, key))).size).toBe(5);
      expect(new Set(mons.map((m) => m.chain)).size).toBe(5);
      expect(mons.filter((m) => taken.has(m.chain))).toEqual([]);
      expect(mons.every((m) => FAMOUS.has(m.name) && m.id <= poolMaxId(day))).toBe(true);
      const sorted = lineupSorted(ids, key, traits);
      expect(correctPlaces(order, sorted).filter(Boolean).length).toBeLessThanOrEqual(1);
    }
  }, 60_000);

  it('deals the same day the same way and another day differently', () => {
    const draw = (day: string) => drawLineup(daybookSeed(day), day, traits, new Set());
    expect(draw('2027-03-05')).toEqual(draw('2027-03-05'));
    expect(draw('2027-03-05').ids).not.toEqual(draw('2027-03-06').ids);
  });

  it('alternates between height and weight', () => {
    expect(['2026-07-01', '2026-07-02', '2026-07-03'].map(lineupKey)).toEqual(['h', 'w', 'h']);
  });

  it('rejects ties and lineups with two legendary species', () => {
    const at = (height: number, i: number, legendary = false) => ({
      ...mon(i + 1),
      height,
      legendary,
      mythical: false,
    });
    expect(
      isFairLineup(
        [5, 8, 11, 15, 20].map((h, i) => at(h, i)),
        'h',
      ),
    ).toBe(true);
    expect(
      isFairLineup(
        [5, 8, 8, 15, 20].map((h, i) => at(h, i)),
        'h',
      ),
    ).toBe(false);
    expect(
      isFairLineup(
        [5, 8, 11, 15, 20].map((h, i) => at(h, i, i < 2)),
        'h',
      ),
    ).toBe(false);
  });
});

describe('lineup moves', () => {
  const sorted = [1, 2, 3, 4, 5];

  it('locks the places that were right at the first check', () => {
    expect(lockedPlaces(null, sorted)).toEqual([false, false, false, false, false]);
    expect(lockedPlaces([2, 1, 3, 5, 4], sorted)).toEqual([false, false, true, false, false]);
  });

  it('swaps over a locked card and never moves it', () => {
    const locked = [false, false, true, false, false];
    expect(freePlace(locked, 1, 1)).toBe(3);
    expect(freePlace(locked, 0, -1)).toBeNull();
    expect(moveCard([2, 1, 3, 5, 4], 1, 3, locked)).toEqual([2, 5, 3, 1, 4]);
    expect(moveCard([2, 1, 3, 5, 4], 3, 0, locked)).toBeNull();
    expect(moveCard([2, 1, 3, 5, 4], 1, 2, locked)).toBeNull();
    expect(moveCard([2, 1, 3, 5, 4], 1, 1, locked)).toBeNull();
    expect(moveCard([2, 1, 3, 5, 4], 1, 5, locked)).toBeNull();
  });

  it('offers a second check only for a changed order', () => {
    const lineup: LineupState = {
      key: 'h',
      ids: [2, 1, 3, 4, 5],
      order: [2, 1, 3, 4, 5],
      first: null,
      checks: 0,
      status: 'open',
    };
    expect(canCheck(lineup)).toBe(true);
    const checked = { ...lineup, first: lineup.order, checks: 1 as const };
    expect(canCheck(checked)).toBe(false);
    expect(canCheck({ ...checked, order: sorted })).toBe(true);
    expect(canCheck({ ...checked, order: sorted, status: 'solved' })).toBe(false);
  });
});
