/** What each of the 24 charms does. */
import type { Trait } from '../../../core/api/trait-index';
import { TRAITS, card, cards, ctx, dex } from './cards.testing';
import { CHARMS, CHARM_IDS, openCharms, type CharmId } from './charms';
import { swapSizeOf, swapsOf } from './deck';
import { cardChips, scoreHand } from './score';
import type { HandCtx } from './types';

const score = (mons: readonly Trait[], over: Partial<HandCtx> = {}) =>
  scoreHand(mons, ctx(over), TRAITS);
/** The same hand without and with a charm. */
const both = (charm: CharmId, mons: readonly Trait[], over: Partial<HandCtx> = {}) =>
  [score(mons, over), score(mons, { ...over, charms: [charm] })] as const;

/** Charm, a card that gets its chips, one that does not. */
const CHIPS: readonly [CharmId, number, Trait, Trait | null][] = [
  ['float-stone', 8, card({ weight: 99 }), card({ weight: 100 })],
  ['iron-ball', 15, card({ weight: 1000 }), card({ weight: 999 })],
  // Eevee and Pichu can evolve; Espeon and Tauros cannot.
  ['eviolite', 6, dex(133), dex(196)],
  ['muscle-band', 4, card(), null],
  // Tauros has no family; Raichu is grown but has one.
  ['everstone', 15, dex(128), dex(26)],
  ['silk-scarf', 7, card({ types: ['fire'] }), card({ types: ['fire', 'rock'] })],
  // Raichu evolved and is fully grown; Pikachu can go on; Tauros never evolved.
  ['macho-brace', 10, dex(26), dex(25)],
];

/** Charm, a hand, its bonus without and with the charm. */
const BONUSES: readonly [CharmId, Partial<Trait>, readonly number[], readonly number[]][] = [
  ['prism-scale', { color: 'red' }, [60, 150, 400], [90, 225, 600]],
  ['expert-belt', { types: ['fire'] }, [50, 150, 350], [75, 225, 525]],
  ['metal-powder', { shape: 'ball' }, [40, 120, 300], [70, 210, 525]],
  ['oval-stone', { eggGroups: ['plant'] }, [20, 80, 200], [40, 160, 400]],
];

/** Charm, percent, when it pays, when it does not. */
const blue = cards(5, { color: 'blue' });
const LUCK: readonly [CharmId, number, readonly Trait[], Partial<HandCtx>, Partial<HandCtx>][] = [
  ['quick-claw', 50, blue, { first: true }, { last: true }],
  ['focus-sash', 80, blue, { last: true }, { first: true }],
  ['metronome', 25, blue, { prev: 'color', streak: 1 }, { prev: 'type', streak: 1 }],
  ['lucky-egg', 14, blue, { eggs: 7 }, { eggs: 0 }],
];

describe('charms for chips', () => {
  for (const [charm, more, yes, no] of CHIPS)
    it(`${charm} gives ${more} chips to the right cards`, () => {
      const chips = (mon: Trait, charms: readonly CharmId[]) =>
        cardChips(mon, ctx({ charms }), TRAITS);
      expect(chips(yes, [charm]) - chips(yes, [])).toBe(more);
      if (no) expect(chips(no, [charm])).toBe(chips(no, []));
      const [without, with_] = both(charm, [yes, ...(no ? [no] : [])]);
      expect(with_.chips - without.chips).toBe(more);
      expect(with_.points).toBeGreaterThan(without.points);
    });

  it('leave out a species that never evolved, even if it is fully grown', () => {
    expect(cardChips(dex(128), ctx({ charms: ['macho-brace'] }), TRAITS)).toBe(49);
  });
});

describe('charms for a bonus', () => {
  for (const [charm, shared, before, after] of BONUSES)
    it(`${charm} raises the bonus of ${CHARMS[charm as 'prism-scale'].bonus}`, () => {
      [3, 4, 5].forEach((n, i) => {
        const [without, with_] = both(charm, cards(n, shared));
        expect([without.combo, with_.combo]).toEqual([before[i], after[i]]);
        expect(with_.counted[0]!.bonus).toBe(after[i]);
      });
    });

  it('can change which combos count', () => {
    const hand = cards(3, { color: 'red', types: ['fire'], shape: 'ball' });
    expect(both('metal-powder', hand).map((s) => s.best)).toEqual(['color', 'shape']);
  });
});

describe('charms for the combo', () => {
  it('scope-lens counts the third-best bonus too', () => {
    const hand = cards(3, { color: 'red', types: ['fire'], shape: 'ball', eggGroups: ['plant'] });
    const [without, with_] = both('scope-lens', hand);
    expect([without.combo, with_.combo]).toEqual([110, 150]);
    expect(with_.counted.map((c) => c.feature)).toEqual(['color', 'type', 'shape']);
  });

  it('soothe-bell makes every biggest group one card bigger for two cards of a family', () => {
    const family = (n: number, others = 0) => [
      ...cards(n, { color: 'red', chain: 7 }),
      ...cards(others, { chain: 7 }),
    ];
    const combos = (mons: readonly Trait[]) => both('soothe-bell', mons).map((s) => s.combo);
    expect(combos(family(2))).toEqual([0, 60]);
    expect(combos(family(4))).toEqual([150, 400]);
    // Five are the most, and one card is no group.
    expect(combos(family(5))).toEqual([400, 400]);
    expect(combos(family(1, 1))).toEqual([0, 0]);
    // The family need not be in the group, but there must be one.
    expect(combos([...cards(3, { color: 'red' }), ...cards(2, { chain: 7 })])).toEqual([60, 150]);
    expect(combos(cards(3, { color: 'red' }))).toEqual([60, 60]);
    // Two equal species are a family too.
    expect(both('soothe-bell', [dex(25), dex(25)])[1].counted.map((c) => c.size)).toEqual([3, 3]);
  });
});

describe('charms for luck', () => {
  for (const [charm, pct, hand, yes, no] of LUCK)
    it(`${charm} adds ${pct} % at the right moment`, () => {
      const [without, with_] = both(charm, hand, yes);
      expect([without.luck, with_.luck]).toEqual([0, pct]);
      expect(with_.luckBy).toEqual([{ charm, pct }]);
      expect(with_.points).toBe(Math.floor((without.points * (100 + pct)) / 100));
      expect(both(charm, hand, no)[1].luck).toBe(0);
    });

  it('life-orb always adds 25 %', () => {
    expect(both('life-orb', [card()]).map((s) => s.luck)).toEqual([0, 25]);
  });

  it('binding-band adds 15 % when five cards all belong to a counting group', () => {
    const three = cards(3, { color: 'red' });
    const luck = (mons: readonly Trait[], charms: readonly CharmId[] = ['binding-band']) =>
      score(mons, { charms }).luck;
    expect(luck([...three, ...cards(2, { color: 'red' })])).toBe(15);
    expect(luck([...three, card(), card()])).toBe(0);
    expect(luck(cards(4, { color: 'red' }))).toBe(0);
    // Two groups together hold all five; the third-best only with the Scope Lens.
    const two = [
      card({ color: 'red', types: ['fire'] }),
      ...cards(2, { color: 'red' }),
      ...cards(2, { types: ['fire'] }),
    ];
    expect(luck(two)).toBe(15);
    const third = [
      ...cards(3, { color: 'red', types: ['fire'], shape: 'ball' }).slice(0, 2),
      card({ color: 'red', types: ['fire'] }),
      card({ shape: 'ball' }),
      card({ color: 'red' }),
    ];
    expect(luck(third)).toBe(0);
    expect(luck(third, ['binding-band', 'scope-lens'])).toBe(15);
  });

  it('metronome adds 25 % per hand in a row, at most 75, and nothing in the first hand', () => {
    const luck = (over: Partial<HandCtx>, hand: readonly Trait[] = blue) =>
      score(hand, { ...over, charms: ['metronome'] }).luck;
    expect([1, 2, 3, 4].map((streak) => luck({ prev: 'color', streak }))).toEqual([25, 50, 75, 75]);
    expect(luck({ first: true, prev: null, streak: 0 })).toBe(0);
    // Two hands without a combo have no feature in common.
    expect(luck({ prev: null, streak: 0 }, [card()])).toBe(0);
  });

  it('kings-rock looks at the chips of the card alone', () => {
    const luck = (chips: number, charms: readonly CharmId[] = ['kings-rock']) =>
      score([card({ chips }), card({ chips: 10 })], { charms }).luck;
    expect([luck(52), luck(51)]).toEqual([30, 0]);
    expect(luck(51, ['kings-rock', 'muscle-band'])).toBe(0);
    expect(score([card({ chips: 52 })], { charms: ['kings-rock'], boss: 'ceiling' }).luck).toBe(30);
  });

  it('adds up instead of multiplying', () => {
    const { luck, luckBy, points } = score(blue, {
      first: true,
      charms: ['quick-claw', 'prism-scale', 'life-orb'],
    });
    expect(luck).toBe(75);
    expect(luckBy.map((l) => l.charm)).toEqual(['quick-claw', 'life-orb']);
    expect(points).toBe((160 * 700 * 175) / 10_000);
  });
});

describe('charms for the round', () => {
  it('change the number of swaps', () => {
    expect(swapsOf([], null)).toBe(3);
    expect(swapsOf(['leftovers'], null)).toBe(5);
    expect(swapsOf(['life-orb'], null)).toBe(2);
    expect(swapsOf(['life-orb', 'leftovers'], null)).toBe(4);
  });

  it('change how many cards a swap takes', () => {
    expect(swapSizeOf([], null)).toBe(3);
    expect(swapSizeOf(['big-root'], null)).toBe(5);
  });

  it('leave the points alone when they work elsewhere', () => {
    for (const charm of ['amulet-coin', 'leftovers', 'big-root', 'exp-share'] as const) {
      const [without, with_] = both(charm, blue, { first: true, last: true });
      expect(with_).toEqual(without);
    }
    expect([CHARMS['amulet-coin'].n, CHARMS['exp-share'].n]).toEqual([2, 1]);
  });
});

describe('the table', () => {
  it('has 24 charms with the kinds of the contract', () => {
    expect(CHARM_IDS).toHaveLength(24);
    const ofKind = (kind: string) => CHARM_IDS.filter((id) => CHARMS[id].rarity === kind).length;
    expect(['common', 'uncommon', 'rare'].map(ofKind)).toEqual([10, 13, 1]);
  });

  it('opens 14 charms at the start and then one after the other', () => {
    expect(openCharms(0)).toEqual([
      'float-stone',
      'iron-ball',
      'eviolite',
      'muscle-band',
      'everstone',
      'silk-scarf',
      'prism-scale',
      'expert-belt',
      'quick-claw',
      'focus-sash',
      'amulet-coin',
      'leftovers',
      'big-root',
      'exp-share',
    ]);
    const opened = [5, 15, 20, 30, 35, 40, 50, 55, 60, 65].map((rounds) =>
      openCharms(rounds).filter((id) => !openCharms(rounds - 1).includes(id)),
    );
    expect(opened).toEqual([
      ['metal-powder'],
      ['macho-brace'],
      ['kings-rock'],
      ['oval-stone'],
      ['life-orb'],
      ['soothe-bell'],
      ['metronome'],
      ['binding-band'],
      ['scope-lens'],
      ['lucky-egg'],
    ]);
    // The daily run has them all, in the order of the table.
    expect(openCharms(999_999)).toEqual(CHARM_IDS);
  });
});
