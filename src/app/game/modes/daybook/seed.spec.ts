import traitFile from '../../../../../public/data/traits.json';
import { parseTraits } from '../../../core/api/trait-index';
import { FAMOUS } from './famous';
import {
  DAYBOOK_EPOCH,
  daybookAnswers,
  daybookNumber,
  daybookSeed,
  freeSeed,
  pageAnswers,
  poolMaxId,
  puzzleSeed,
} from './seed';

const traits = parseTraits(traitFile);
const chain = (id: number) => traits[id - 1]!.chain;
const dayAt = (n: number) =>
  new Date(Date.parse(DAYBOOK_EPOCH) + n * 86_400_000).toISOString().slice(0, 10);

describe('seeds and page numbers', () => {
  it('counts pages from the epoch', () => {
    expect(daybookNumber(DAYBOOK_EPOCH)).toBe(1);
    expect(daybookNumber('2027-01-01')).toBe(10);
  });

  it('names one seed per day and puzzle', () => {
    expect(puzzleSeed(daybookSeed('2026-12-23'), 'cry')).toBe('daybook:2026-12-23:cry');
    expect(freeSeed(-1)).toBe('daybook:free:1z141z3');
  });

  it('widens the pool over the week', () => {
    // 2026-12-28 is a Monday.
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => poolMaxId(dayAt(5 + n)))).toEqual([
      386, 386, 721, 721, 721, 1025, 1025,
    ]);
  });
});

describe('daybookAnswers', () => {
  const year = Array.from({ length: 365 }, (_, n) => ({
    day: dayAt(n),
    ...daybookAnswers(dayAt(n), traits),
  }));

  it('draws inside the pool of the day, the cry from the famous species', () => {
    for (const { day, dossier, cry } of year) {
      expect(dossier).toBeLessThanOrEqual(poolMaxId(day));
      expect(cry).toBeLessThanOrEqual(poolMaxId(day));
      expect(FAMOUS.has(traits[cry - 1]!.name)).toBe(true);
    }
  });

  it('repeats no family within 30 days', () => {
    const last = new Map<number, number>();
    year.forEach(({ dossier, cry }, n) => {
      for (const id of [dossier, cry]) {
        const before = last.get(chain(id));
        if (before !== undefined) expect(n - before).toBeGreaterThan(30);
        last.set(chain(id), n);
      }
    });
  });

  it('gives fixed days fixed answers', () => {
    const at = (day: string) => daybookAnswers(day, traits);
    expect([at('2026-12-23'), at('2027-01-02'), at('2027-06-15')]).toEqual([
      { dossier: 424, cry: 311 },
      { dossier: 480, cry: 393 },
      { dossier: 151, cry: 12 },
    ]);
  });

  it('draws a day before the epoch without a history', () => {
    const day = '2026-12-01';
    expect(daybookAnswers(day, traits)).toEqual(daybookAnswers(day, traits));
  });

  it('follows the history only for the daily seed', () => {
    const day = dayAt(40);
    expect(pageAnswers(daybookSeed(day), day, traits)).toEqual(daybookAnswers(day, traits));
    for (let r = 0; r < 50; r++) {
      const { dossier, cry } = pageAnswers(freeSeed(r), day, traits);
      expect(chain(dossier)).not.toBe(chain(cry));
    }
  });
});
