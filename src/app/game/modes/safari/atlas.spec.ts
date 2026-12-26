import { SAFARI_REGIONS, speciesOf } from './areas';
import { ATLAS, ATLAS_AREAS, ATLAS_SPECIES, countBook, regionOfArea } from './atlas';
import { EMPTY_SAFARI_META } from './meta';
import { SHIPPED } from './safari.testing';

const speciesIn = (areas: (typeof SHIPPED)[number]['areas']) =>
  new Set(areas.flatMap((area) => speciesOf(area)));

describe('the atlas of the Safari book', () => {
  it('knows the region of every shipped area and how much there is to find', () => {
    for (const { id, areas } of SHIPPED) {
      expect(ATLAS[id], id).toEqual({ areas: areas.length, species: speciesIn(areas).size });
      expect(new Set(areas.map((area) => regionOfArea(area.id))), id).toEqual(new Set([id]));
    }
    const all = SHIPPED.flatMap(({ areas }) => areas);
    expect([all.length, speciesIn(all).size]).toEqual([ATLAS_AREAS, ATLAS_SPECIES]);
    expect(regionOfArea(99_999)).toBeNull();
  });

  it('counts a species once in a region and once in all', () => {
    const [kanto, johto] = SHIPPED;
    const book = {
      [kanto!.areas[0]!.id]: [16, 25],
      [kanto!.areas[1]!.id]: [16],
      [johto!.areas[0]!.id]: [16, 19],
      // No longer in any file.
      99999: [150],
    };
    const counts = countBook({ book, complete: [johto!.areas[0]!.id, 99_999] });
    expect(counts).toMatchObject({ species: 3, complete: 1 });
    expect(counts.regions.kanto).toEqual({ species: 2, complete: 0 });
    expect(counts.regions.johto).toEqual({ species: 2, complete: 1 });
    expect(counts.regions.galar).toEqual({ species: 0, complete: 0 });
    expect(countBook(EMPTY_SAFARI_META).species).toBe(0);
  });

  it('never shows more than there is', () => {
    const ids = Array.from({ length: 1025 }, (_, i) => i + 1);
    const book = Object.fromEntries(SHIPPED.map(({ areas }) => [areas[0]!.id, ids]));
    const counts = countBook({ book, complete: [] });
    expect(counts.species).toBe(ATLAS_SPECIES);
    for (const id of SAFARI_REGIONS) expect(counts.regions[id].species).toBe(ATLAS[id].species);
  });
});
