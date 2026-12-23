import traitFile from '../../../../../public/data/traits.json';
import { parseTraits, type Trait } from '../../../core/api/trait-index';
import {
  BRIDGE_PAR,
  MAX_LINKS,
  areNeighbours,
  bridgeCandidates,
  bridgeDistances,
  drawBridge,
  extendBridge,
  filterCandidates,
  linksUsed,
  neighbourIds,
  sharedFeatures,
  shortestPath,
} from './bridge';
import { FAMOUS, poolMaxId } from './famous';
import { DAYBOOK_EPOCH, daybookAnswers, daybookSeed } from './seed';

const traits = parseTraits(traitFile);
const mon = (id: number) => traits[id - 1]!;
const dayAt = (n: number) =>
  new Date(Date.parse(DAYBOOK_EPOCH) + n * 86_400_000).toISOString().slice(0, 10);
const link = (path: readonly number[]) =>
  path.slice(1).every((id, i) => areNeighbours(mon(path[i]!), mon(id)));

describe('shared features', () => {
  const base: Trait = { ...mon(1), types: ['grass', 'poison'], eggGroups: ['monster', 'plant'] };
  const other = (over: Partial<Trait>): Trait => ({
    ...base,
    id: 2,
    types: ['fire'],
    eggGroups: ['bug'],
    color: 'x',
    shape: 'y',
    ...over,
  });

  it('counts two shared types or egg groups once', () => {
    const twin = other({ types: base.types, eggGroups: base.eggGroups });
    expect(sharedFeatures(base, twin)).toEqual(['type', 'egg']);
    expect(areNeighbours(base, twin)).toBe(true);
    expect(areNeighbours(base, other({ types: base.types }))).toBe(false);
  });

  it('never counts the egg group of species that cannot breed', () => {
    const sterile = { ...base, eggGroups: ['no-eggs'] };
    expect(sharedFeatures(sterile, other({ eggGroups: ['no-eggs'] }))).toEqual([]);
  });
});

describe('drawBridge', () => {
  it('gives every day of a year two ends exactly three steps apart', () => {
    let spent = 0;
    for (let n = 0; n < 365; n++) {
      const day = dayAt(n);
      const { dossier, cry } = daybookAnswers(day, traits);
      const taken = new Set([mon(dossier).chain, mon(cry).chain]);
      const before = performance.now();
      const { start, goal } = drawBridge(daybookSeed(day), day, traits, taken);
      spent += performance.now() - before;

      expect(bridgeDistances(traits, goal).get(start)).toBe(BRIDGE_PAR);
      for (const id of [start, goal]) {
        expect(FAMOUS.has(mon(id).name)).toBe(true);
        expect(id).toBeLessThanOrEqual(poolMaxId(day));
        expect(taken.has(mon(id).chain)).toBe(false);
      }
      expect(mon(start).chain).not.toBe(mon(goal).chain);
    }
    expect(spent / 365).toBeLessThan(250);
  }, 120_000);

  it('deals the same day the same way', () => {
    const draw = () => drawBridge(daybookSeed('2027-03-05'), '2027-03-05', traits, new Set());
    const first = draw();
    // A fresh array has no cached graph.
    expect(drawBridge(daybookSeed('2027-03-05'), '2027-03-05', [...traits], new Set())).toEqual(
      first,
    );
  });
});

describe('crossing the bridge', () => {
  const day = '2027-03-05';
  const { start, goal } = drawBridge(daybookSeed(day), day, traits, new Set());
  const way = shortestPath(traits, start, goal);

  it('finds a shortest way whose every step is allowed', () => {
    expect([way[0], way[way.length - 1], linksUsed(way)]).toEqual([start, goal, BRIDGE_PAR]);
    expect(link(way)).toBe(true);
    expect(way.slice(1, -1).every((id) => FAMOUS.has(mon(id).name))).toBe(true);
  });

  it('appends the goal once it is one step away', () => {
    const one = extendBridge(traits, [start], goal, way[1]!)!;
    expect(one).toEqual([start, way[1]]);
    expect(extendBridge(traits, one, goal, way[2]!)).toEqual(way);
    expect(extendBridge(traits, way, goal, way[1]!)).toBeNull();
  });

  it('refuses strangers, repeats, the goal itself and a seventh pick', () => {
    const stranger = traits.find((t) => t.id !== start && !areNeighbours(mon(start), t))!;
    expect(extendBridge(traits, [start], goal, stranger.id)).toBeNull();
    expect(extendBridge(traits, [start], goal, start)).toBeNull();
    expect(extendBridge(traits, [start], goal, goal)).toBeNull();

    // Six picks that never come next to the goal.
    const path = [start];
    while (path.length < MAX_LINKS) {
      const next = [...neighbourIds(traits, path[path.length - 1]!)].find(
        (id) => id !== goal && !path.includes(id) && !neighbourIds(traits, id).has(goal),
      )!;
      path.push(next);
    }
    const last = [...neighbourIds(traits, path[path.length - 1]!)].find(
      (id) => !path.includes(id),
    )!;
    expect(extendBridge(traits, path, goal, last)).toBeNull();
  });

  it('lists every unused neighbour, most shared features first', () => {
    const path = [start, way[1]!];
    const list = bridgeCandidates(traits, path, goal);
    const expected = [...neighbourIds(traits, way[1]!)].filter((id) => id !== start && id !== goal);
    expect(list.map((c) => c.id).sort((a, b) => a - b)).toEqual(expected);
    list.slice(1).forEach((c, i) => {
      const above = list[i]!;
      const ordered =
        above.shared.length > c.shared.length ||
        (above.shared.length === c.shared.length && above.id < c.id);
      expect(ordered).toBe(true);
    });

    const colored = filterCandidates(list, ['color']);
    expect(colored.every((c) => mon(c.id).color === mon(goal).color)).toBe(true);
    expect(colored.length).toBe(list.filter((c) => mon(c.id).color === mon(goal).color).length);
    expect(filterCandidates(list, [])).toHaveLength(list.length);
  });
});
