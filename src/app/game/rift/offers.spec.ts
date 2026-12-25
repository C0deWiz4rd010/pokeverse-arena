import { SeededRng } from '../../core/utils/rng';
import { BOON_IDS, FAMILIES, familyOf } from './boons';
import { KITS } from './data/kits';
import { ITEM_CAP, ITEM_IDS } from './items';
import { kitOf } from './kit';
import {
  HEAL_PCT,
  START_ITEMS,
  applyOffer,
  possibleBoons,
  possibleItems,
  rollOffer,
} from './offers';
import type { BoonId, Build, FamilyId, ItemId, Offer, RiftState } from './types';

const PIKACHU = 25;
const EEVEE = 133;
const FOUR: readonly FamilyId[] = ['fire', 'ice', 'water', 'rock'];
const NOTHING: Build = { boons: [], items: [] };

function state(change: Partial<RiftState> = {}): RiftState {
  const help = { tempo: 100, warnPct: 100, damagePct: 100 } as const;
  return {
    rev: 0,
    daily: false,
    phase: 'offer',
    room: 0,
    path: [],
    species: PIKACHU,
    hp: 999,
    sparks: 0,
    build: NOTHING,
    risk: 0,
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    assist: help,
    eased: help,
    revived: false,
    rerolled: 0,
    restarts: 0,
    roomRestarts: 0,
    ticks: 0,
    kills: 0,
    shards: 0,
    won: false,
    ...change,
  };
}

const have = (boons: readonly BoonId[], rank: 1 | 2 = 1, items: readonly ItemId[] = []): Build => ({
  boons: boons.map((id) => ({ id, rank })),
  items,
});
const idOf = (offer: Offer): string => (offer.t === 'heal' ? `heal ${offer.pct}` : offer.id);
const boonsOf = (offers: readonly Offer[]) => offers.flatMap((o) => (o.t === 'boon' ? [o] : []));
const seeds = (count: number): string[] => Array.from({ length: count }, (_, i) => `seed-${i}`);

/** Any state a run could be in, and many it could not. */
function anyState(rng: SeededRng): { s: RiftState; families: FamilyId[] } {
  const families = rng.shuffle(FAMILIES).slice(0, 4);
  const most = rng.pick([0, 3, 8, 16]);
  const boons = rng
    .shuffle(BOON_IDS.filter((id) => families.includes(familyOf(id))))
    .slice(0, most)
    .map((id) => ({ id, rank: most === 16 || rng.chance(0.4) ? (2 as const) : (1 as const) }));
  const perks = {
    hp: rng.pick([0, 1, 2, 3] as const),
    rerolls: 0,
    sparks: 0,
    items: rng.shuffle(ITEM_IDS).slice(0, rng.int(0, 8)),
  } as const;
  const items = rng.shuffle(ITEM_IDS).slice(0, rng.int(0, ITEM_CAP));
  const species = rng.pick(KITS).species;
  const s = state({
    room: rng.int(0, 13),
    species,
    hp: rng.int(1, 200),
    build: { boons, items },
    perks,
    rerolled: rng.int(0, 4),
  });
  return { s, families };
}

describe('an offer', () => {
  it('always has three different cards that can be taken, in any state', () => {
    for (const seed of seeds(3000)) {
      const { s, families } = anyState(new SeededRng(seed));
      const offers = rollOffer(s, families, seed);
      expect(offers).toHaveLength(3);
      expect(new Set(offers.map(idOf)).size, seed).toBe(3);
      for (const offer of offers) {
        const after = applyOffer(s.build, offer);
        if (offer.t === 'heal') {
          expect(offer.pct).toBeGreaterThan(0);
          continue;
        }
        // Worth taking: every boon and item changes something.
        expect(after, `${seed} ${offer.id}`).not.toBe(s.build);
        if (offer.t === 'boon') expect(families).toContain(familyOf(offer.id));
      }
    }
  });

  it('is the same for the same state, and another one for another room or seed', () => {
    const offers = seeds(50).map((seed) => rollOffer(state(), FOUR, seed));
    expect(offers).toEqual(seeds(50).map((seed) => rollOffer(state(), FOUR, seed)));
    expect(new Set(offers.map((one) => one.map(idOf).join())).size).toBeGreaterThan(30);
    const rooms = [0, 1, 2, 3, 5].map((room) => rollOffer(state({ room }), FOUR, 'a'));
    expect(new Set(rooms.map((one) => one.map(idOf).join())).size).toBeGreaterThan(3);
  });

  it('has a boon of a family you own, one of another family and an item', () => {
    for (const seed of seeds(1000)) {
      const s = state({ build: have(['ice-first']) });
      const [first, second, third] = rollOffer(s, FOUR, seed);
      expect(first.t === 'boon' && familyOf(first.id), seed).toBe('ice');
      expect(second.t === 'boon' && familyOf(second.id), seed).not.toBe('ice');
      expect(third.t, seed).toBe('item');
    }
  });

  it('starts with two different families as long as you own none', () => {
    for (const seed of seeds(1000)) {
      const [first, second, third] = rollOffer(state(), FOUR, seed);
      const families = boonsOf([first, second]).map(({ id }) => familyOf(id));
      expect(new Set(families).size, seed).toBe(2);
      expect(third.t).toBe('item');
    }
  });

  it('shows every boon that can work and every item sooner or later', () => {
    const met = new Set(seeds(1000).flatMap((seed) => rollOffer(state(), FOUR, seed).map(idOf)));
    // Pikachu alone burns nobody and pushes nobody. It can paralyse.
    const never = ['fire-passive', 'water-passive'];
    const boons = BOON_IDS.filter((id) => FOUR.includes(familyOf(id)) && !never.includes(id));
    expect([...met].sort()).toEqual([...boons, ...START_ITEMS].sort());
  });
});

describe('the third card', () => {
  const max = kitOf(PIKACHU)!.stats.hp;

  it('heals below 40 % of your HP, and only then', () => {
    const limit = Math.ceil(max * 0.4);
    const third = (change: Partial<RiftState>) => rollOffer(state(change), FOUR, 'a')[2];
    expect(third({ hp: limit - 1 })).toEqual({ t: 'heal', pct: HEAL_PCT });
    expect(third({ hp: limit }).t).toBe('item');
    // Also with full hands, and in every new offer.
    const items = ITEM_IDS.slice(0, ITEM_CAP);
    for (const rerolled of [0, 1, 2]) {
      const hurt = { hp: 1, rerolled, build: { boons: [], items } };
      expect(third(hurt)).toEqual({ t: 'heal', pct: HEAL_PCT });
    }
  });

  it('counts the HP that a boon and the camp add', () => {
    const perks = { hp: 3, rerolls: 0, sparks: 0, items: [] } as const;
    // Healthy with the HP of the kit, hurt with 12 % and 15 % on top.
    const hp = Math.ceil(max * 0.4);
    const third = (change: Partial<RiftState>) =>
      rollOffer(state({ hp, ...change }), FOUR, 'a')[2].t;
    expect(third({})).toBe('item');
    expect(third({ build: have(['grass-passive']) })).toBe('heal');
    expect(third({ perks })).toBe('heal');
  });

  it('is a third boon once four items are held', () => {
    for (const seed of seeds(1000)) {
      const build = have(['ice-first'], 1, ITEM_IDS.slice(0, ITEM_CAP));
      const offers = rollOffer(state({ build }), FOUR, seed);
      expect(boonsOf(offers), seed).toHaveLength(3);
      expect(new Set(offers.map(idOf)).size, seed).toBe(3);
    }
  });
});

describe('ranks', () => {
  it('a boon you have comes back as ★2, and one at ★2 never again', () => {
    const build: Build = {
      boons: [
        { id: 'ice-first', rank: 1 },
        { id: 'ice-others', rank: 2 },
      ],
      items: [],
    };
    const met = new Map<string, Set<number>>();
    for (const seed of seeds(1000)) {
      for (const { id, rank } of boonsOf(rollOffer(state({ build }), FOUR, seed))) {
        met.set(id, (met.get(id) ?? new Set()).add(rank));
      }
    }
    expect(met.has('ice-others')).toBe(false);
    for (const [id, ranks] of met) expect([...ranks], id).toEqual([id === 'ice-first' ? 2 : 1]);
  });

  it.each([
    [3, 1],
    [4, 2],
    [5, 1],
    [9, 2],
    [10, 1],
    [13, 1],
  ])('after room %i new boons come as ★%i', (room, rank) => {
    for (const seed of seeds(100)) {
      const offers = rollOffer(state({ room }), FOUR, seed);
      expect(boonsOf(offers).map((one) => one.rank)).toEqual([rank, rank]);
    }
  });
});

describe('boons that cannot work', () => {
  const offered = (species: number, boons: readonly BoonId[], id: BoonId): boolean =>
    possibleBoons(state({ species, build: have(boons) }), FAMILIES).some((one) => one.id === id);

  // Eevee has none of the three problems.
  it.each<[BoonId, readonly BoonId[], readonly BoonId[]]>([
    [
      'fire-passive',
      ['fire-first', 'fire-others', 'fire-dodge'],
      ['ice-first', 'water-first', 'electric-dodge'],
    ],
    [
      'ice-passive',
      [
        'ice-first',
        'ice-others',
        'ice-dodge',
        'grass-others',
        'grass-dodge',
        'electric-dodge',
        'rock-others',
      ],
      ['fire-first', 'water-first', 'grass-first', 'rock-dodge', 'electric-first'],
    ],
    ['water-passive', ['water-first', 'water-dodge'], ['water-others', 'ice-first', 'fire-dodge']],
  ])('%s needs a boon that brings the problem along', (id, helpful, useless) => {
    expect(offered(EEVEE, [], id)).toBe(false);
    for (const one of helpful) expect(offered(EEVEE, [one], id), one).toBe(true);
    for (const one of useless) expect(offered(EEVEE, [one], id), one).toBe(false);
  });

  it('or a Pokémon that does it with its moves', () => {
    const who = (id: BoonId) =>
      KITS.filter(({ species }) => offered(species, [], id)).map(({ slug }) => slug);
    expect(who('fire-passive')).toEqual(['charmander', 'crobat', 'dragonite', 'clefairy']);
    expect(who('ice-passive')).toEqual([
      'pikachu',
      'bulbasaur',
      'squirtle',
      'lucario',
      'mamoswine',
      'marowak',
      'mewtwo',
      'tyranitar',
      'gengar',
      'metagross',
    ]);
    expect(who('water-passive')).toEqual(['squirtle']);
  });

  it('are missing even when their family is all you own', () => {
    for (const seed of seeds(1000)) {
      const s = state({ species: EEVEE, build: have(['water-others']) });
      const ids = rollOffer(s, FAMILIES.slice(0, 4), seed).map(idOf);
      expect(ids).not.toContain('water-passive');
      expect(ids).not.toContain('fire-passive');
    }
  });
});

describe('a new offer', () => {
  it('has none of the cards before it, and follows from the state too', () => {
    for (const seed of seeds(1000)) {
      const at = (rerolled: number) =>
        rollOffer(state({ rerolled, build: have(['fire-first', 'rock-dodge']) }), FOUR, seed);
      const all = [at(0), at(1), at(2)].map((one) => one.map(idOf));
      expect(
        all[1]!.filter((id) => all[0]!.includes(id)),
        seed,
      ).toEqual([]);
      expect(
        all[2]!.filter((id) => all[1]!.includes(id)),
        seed,
      ).toEqual([]);
      expect(at(1)).toEqual(at(1));
    }
  });

  it('is a boon when the only item left has just been there', () => {
    const items: ItemId[] = ['leftovers', 'focus-sash', 'quick-claw'];
    const at = (rerolled: number) =>
      rollOffer(state({ rerolled, build: { boons: [], items } }), FOUR, 'a')[2];
    expect(at(0)).toEqual({ t: 'item', id: 'wide-lens' });
    expect(at(1).t).toBe('boon');
    expect(at(2)).toEqual({ t: 'item', id: 'wide-lens' });
  });

  it('comes at once however broken the counter is', () => {
    expect(rollOffer(state({ rerolled: 1e9 }), FOUR, 'a')).toHaveLength(3);
  });
});

describe('when almost nothing is left', () => {
  const all = BOON_IDS.filter((id) => FOUR.includes(familyOf(id)));
  const items = ITEM_IDS.slice(0, ITEM_CAP);

  it('three heals of different size stand in for everything', () => {
    const offers = rollOffer(state({ build: have(all, 2, items) }), FOUR, 'a');
    expect(offers.map(idOf)).toEqual(['heal 25', 'heal 20', 'heal 15']);
    // Hurt, the best of them keeps its place.
    const hurt = rollOffer(state({ hp: 1, build: have(all, 2, items) }), FOUR, 'a');
    expect(hurt.map(idOf)).toEqual(['heal 20', 'heal 15', 'heal 25']);
  });

  it('the last boon and items come before them', () => {
    const boons = all.map((id) => ({ id, rank: id === 'ice-dodge' ? 1 : 2 }) as const);
    const offers = rollOffer(state({ build: { boons, items: [] } }), FOUR, 'a');
    expect(offers[0]).toEqual({ t: 'boon', id: 'ice-dodge', rank: 2 });
    expect(offers.slice(1).map(({ t }) => t)).toEqual(['item', 'item']);
  });

  it('a state without families or with an unknown Pokémon still gets cards', () => {
    const offers = rollOffer(state({ species: 9999, hp: 1 }), [], 'a');
    expect(new Set(offers.map(idOf)).size).toBe(3);
  });
});

describe('items', () => {
  it('four are known from the start, the camp adds the others', () => {
    expect(START_ITEMS).toHaveLength(4);
    const known = (items: readonly ItemId[]) =>
      possibleItems(state({ perks: { hp: 0, rerolls: 0, sparks: 0, items } })).map(idOf);
    expect(known([]).sort()).toEqual([...START_ITEMS].sort());
    expect(known(['life-orb'])).toHaveLength(5);
    expect(known(ITEM_IDS)).toEqual(ITEM_IDS);
  });
});

describe('taking a card', () => {
  const build: Build = { boons: [{ id: 'ice-first', rank: 1 }], items: ['leftovers'] };

  it('adds a boon or an item and leaves the old build alone', () => {
    expect(applyOffer(build, { t: 'boon', id: 'fire-first', rank: 2 }).boons).toEqual([
      { id: 'ice-first', rank: 1 },
      { id: 'fire-first', rank: 2 },
    ]);
    expect(applyOffer(build, { t: 'item', id: 'metronome' }).items).toEqual([
      'leftovers',
      'metronome',
    ]);
    expect(build).toEqual({ boons: [{ id: 'ice-first', rank: 1 }], items: ['leftovers'] });
  });

  it('raises a rank in its place and never lowers one', () => {
    const better = applyOffer(build, { t: 'boon', id: 'ice-first', rank: 2 });
    expect(better.boons).toEqual([{ id: 'ice-first', rank: 2 }]);
    expect(applyOffer(better, { t: 'boon', id: 'ice-first', rank: 1 })).toBe(better);
    expect(applyOffer(better, { t: 'boon', id: 'ice-first', rank: 2 })).toBe(better);
  });

  it('changes nothing for a heal, an item you hold and a fifth item', () => {
    expect(applyOffer(build, { t: 'heal', pct: 25 })).toBe(build);
    expect(applyOffer(build, { t: 'item', id: 'leftovers' })).toBe(build);
    const full: Build = { boons: [], items: ITEM_IDS.slice(0, ITEM_CAP) };
    expect(applyOffer(full, { t: 'item', id: ITEM_IDS[ITEM_CAP]! })).toBe(full);
  });
});

describe('whole runs', () => {
  /** Eleven offers, the last boss gives none; always the first card, or always any. */
  function run(seed: string, choose: (rng: SeededRng) => number): Build {
    const rng = new SeededRng(`${seed}:choices`);
    const families = rng.shuffle(FAMILIES).slice(0, 4);
    const species = rng.pick(KITS).species;
    let build = NOTHING;
    for (const room of [0, 1, 3, 4, 5, 6, 8, 9, 10, 11, 13]) {
      const offers = rollOffer(state({ room, species, build }), families, seed);
      const next = applyOffer(build, offers[choose(rng)]!);
      expect(next).not.toBe(build);
      build = next;
    }
    return build;
  }
  const largestFamily = ({ boons }: Build): number =>
    Math.max(...FAMILIES.map((one) => boons.filter(({ id }) => familyOf(id) === one).length));

  it('let a set of two be finished in every run, and a set of four in some', () => {
    const builds = seeds(300).map((seed) => run(seed, () => 0));
    const share = (count: number): number =>
      builds.filter((build) => largestFamily(build) >= count).length / builds.length;
    expect(share(2)).toBeGreaterThan(0.95);
    expect(share(4)).toBeGreaterThan(0.3);
  });

  it('never hold more than four items', () => {
    for (const seed of seeds(300)) {
      const build = run(seed, (rng) => rng.int(0, 2));
      expect(build.items.length).toBeLessThanOrEqual(ITEM_CAP);
      expect(new Set(build.items).size).toBe(build.items.length);
    }
  });
});
