import { SAFARI_REGIONS, dailyRegion, drawAreas, speciesOf, waysOf } from './areas';
import { SHIPPED, TINY, areaOf, freeSeed, regionOf, spot } from './safari.testing';

const FOOT = { foot: [spot(16), spot(19)] };
const BOTH = { ...FOOT, rod: [spot(129), spot(19)] };

describe('the region of a day', () => {
  it('goes three regions on every day, so that each comes once in 8 days', () => {
    const days = Array.from({ length: 16 }, (_, i) =>
      dailyRegion(new Date(Date.UTC(2026, 11, 28 + i)).toISOString().slice(0, 10)),
    );
    for (let i = 0; i < 8; i++) expect(new Set(days.slice(i, i + 8)).size).toBe(8);
    const places = days.map((id) => SAFARI_REGIONS.indexOf(id));
    for (let i = 1; i < 16; i++) expect(places[i]).toBe((places[i - 1]! + 3) % 8);
  });

  it('never changes for a day', () => {
    // 1970-01-01 is day 0; 2027-01-15 is day 20,833.
    expect(dailyRegion('1970-01-01')).toBe('kanto');
    expect(dailyRegion('2027-01-15')).toBe(SAFARI_REGIONS[(20_833 * 3) % 8]);
  });
});

describe('an area', () => {
  it('knows its ways and every species once', () => {
    const area = areaOf(1, BOTH);
    expect(waysOf(area)).toEqual(['foot', 'rod']);
    expect(speciesOf(area)).toEqual([16, 19, 129]);
  });
});

describe('the three areas of a run', () => {
  it('are of different places and offer a choice of ways, in every region', () => {
    for (const region of SHIPPED) {
      for (let i = 0; i < 300; i++) {
        const trio = drawAreas(freeSeed(i), region);
        expect(new Set(trio.map((area) => area.loc)).size).toBe(3);
        expect(trio.some((area) => waysOf(area).length > 1)).toBe(true);
      }
    }
  });

  it('are the same for the same seed and differ between seeds', () => {
    const ids = (seed: string) => drawAreas(seed, SHIPPED[0]!).map((area) => area.id);
    expect(ids('safari:2027-01-15')).toEqual(ids('safari:2027-01-15'));
    expect(new Set(Array.from({ length: 50 }, (_, i) => ids(freeSeed(i)).join())).size).toBe(50);
  });

  it('get another third area when none has two ways, but never one of the same place', () => {
    const region = regionOf(
      areaOf(1, FOOT),
      areaOf(2, FOOT),
      areaOf(3, FOOT),
      areaOf(4, BOTH, { loc: 1 }),
      areaOf(5, BOTH),
    );
    let replaced = 0;
    for (let i = 0; i < 200; i++) {
      const trio = drawAreas(freeSeed(i), region);
      expect(new Set(trio.map((area) => area.loc)).size).toBe(3);
      expect(trio.some((area) => waysOf(area).length > 1)).toBe(true);
      if (trio[2].id === 5) replaced++;
    }
    expect(replaced).toBeGreaterThan(0);
  });

  it('stay as they are when no area of the region has two ways', () => {
    const region = regionOf(areaOf(1, FOOT), areaOf(2, FOOT), areaOf(3, FOOT));
    const ids = drawAreas('safari:free:a', region).map((area) => area.id);
    expect(ids.sort()).toEqual([1, 2, 3]);
    expect(drawAreas('safari:free:a', TINY)).toHaveLength(3);
  });
});
