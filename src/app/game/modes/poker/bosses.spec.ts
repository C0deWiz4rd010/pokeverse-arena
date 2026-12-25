/** What each of the ten bosses does, and when it comes. */
import type { Trait } from '../../../core/api/trait-index';
import { BOSS_IDS, NEVER_LAST, bossAt, bossOf, bossesFor, type BossId } from './bosses';
import { TRAITS, card, cards, ctx, dex } from './cards.testing';
import { handsOf, swapSizeOf, swapsOf } from './deck';
import { DECK_IDS } from './decks';
import { cardChips, scoreHand } from './score';
import type { HandCtx } from './types';

const score = (mons: readonly Trait[], over: Partial<HandCtx> = {}) =>
  scoreHand(mons, ctx(over), TRAITS);

const FULL = cards(5, { color: 'red', types: ['fire'], shape: 'ball', eggGroups: ['plant'] });
const features = (boss: BossId | null) => score(FULL, { boss }).counted.map((c) => c.feature);

describe('bosses that change the points', () => {
  it('fog, jumble and mirrors take features away', () => {
    expect(features(null)).toEqual(['color', 'type']);
    expect(features('fog')).toEqual(['type', 'shape']);
    expect(features('jumble')).toEqual(['color', 'shape']);
    const shapes = cards(5, { shape: 'ball', eggGroups: ['plant'] });
    expect(score(shapes).combo).toBe(500);
    expect(score(shapes, { boss: 'mirrors' }).combo).toBe(0);
  });

  it('ceiling takes a quarter of the chips of cards from 1 m on', () => {
    const chips = (height: number) => cardChips(card({ height }), ctx({ boss: 'ceiling' }), TRAITS);
    expect([chips(9), chips(10)]).toEqual([32, 24]);
    expect(score(cards(5, { height: 10 }), { boss: 'ceiling' }).points).toBe(120);
  });

  it('nest takes a quarter of the chips of evolved Pokémon', () => {
    const chips = (id: number) => [
      cardChips(dex(id), ctx(), TRAITS),
      cardChips(dex(id), ctx({ boss: 'nest' }), TRAITS),
    ];
    expect(chips(172)).toEqual([20, 20]);
    // Pikachu counts as evolved, because Pichu came later.
    expect(chips(25)).toEqual([32, 24]);
  });

  it('cut the chips after the charms added theirs', () => {
    const over = { boss: 'ceiling', charms: ['muscle-band'] } as const;
    // (32 + 4) × 3/4, not 32 × 3/4 + 4.
    expect(cardChips(card({ height: 10 }), ctx(over), TRAITS)).toBe(27);
  });

  it('echo halves the combo when the best feature repeats, but not in the first hand', () => {
    const combo = (over: Partial<HandCtx>) => score(FULL, { boss: 'echo', ...over }).combo;
    expect(combo({ first: true })).toBe(750);
    expect(combo({ prev: 'color', streak: 1 })).toBe(375);
    expect(combo({ prev: 'type', streak: 1 })).toBe(750);
    expect(score(FULL, { prev: 'color', streak: 1 }).combo).toBe(750);
    // An odd sum is rounded down, and the Metronome still pays.
    const odd = score(cards(3, { types: ['fire'] }), {
      boss: 'echo',
      prev: 'type',
      streak: 1,
      charms: ['expert-belt', 'metronome'],
    });
    expect([odd.combo, odd.luck]).toEqual([37, 25]);
  });

  it('tunnel halves every bonus after the best one', () => {
    const over = { boss: 'tunnel', charms: ['scope-lens'] } as const;
    expect(score(FULL, { boss: 'tunnel' }).counted.map((c) => c.bonus)).toEqual([400, 175]);
    expect(score(FULL, over).counted.map((c) => c.bonus)).toEqual([400, 175, 150]);
    expect(score(FULL, over).combo).toBe(725);
  });

  it('sleepy puts only the oldest charm to sleep', () => {
    const luck = (charms: HandCtx['charms']) =>
      score(FULL, { boss: 'sleepy', first: true, charms }).luck;
    expect(luck(['quick-claw', 'life-orb'])).toBe(25);
    expect(luck(['life-orb', 'quick-claw'])).toBe(50);
    expect(luck([])).toBe(0);
    const belt = { boss: 'sleepy', charms: ['expert-belt', 'muscle-band'] } as const;
    const { combo, chips } = score(cards(3, { types: ['fire'] }), belt);
    expect([combo, chips]).toEqual([50, 108]);
  });
});

describe('bosses that change the round', () => {
  it('short leaves three hands', () => {
    expect([handsOf(null), handsOf('short'), handsOf('fog')]).toEqual([4, 3, 4]);
  });

  it('sticky leaves one swap at most, whatever the charms say', () => {
    expect(swapsOf([], 'sticky')).toBe(1);
    expect(swapsOf(['leftovers'], 'sticky')).toBe(1);
    expect(swapsOf(['leftovers'], 'fog')).toBe(5);
  });

  it('sleepy also stops charms that work for the round', () => {
    expect(swapsOf(['leftovers', 'life-orb'], 'sleepy')).toBe(2);
    expect(swapsOf(['life-orb', 'leftovers'], 'sleepy')).toBe(5);
    expect(swapSizeOf(['big-root'], 'sleepy')).toBe(3);
  });

  it('every boss changes something', () => {
    const shown: Record<BossId, boolean> = {
      fog: features('fog')[0] !== 'color',
      jumble: !features('jumble').includes('type'),
      mirrors: score(cards(5, { shape: 'ball' }), { boss: 'mirrors' }).combo === 0,
      ceiling: score(cards(1, { height: 10 }), { boss: 'ceiling' }).points === 24,
      nest: score([dex(25)], { boss: 'nest' }).points === 24,
      short: handsOf('short') === 3,
      echo: score(FULL, { boss: 'echo', prev: 'color', streak: 1 }).combo === 375,
      tunnel: score(FULL, { boss: 'tunnel' }).combo === 575,
      sticky: swapsOf([], 'sticky') === 1,
      sleepy: score(FULL, { boss: 'sleepy', charms: ['life-orb'] }).luck === 0,
    };
    expect(Object.keys(shown).sort()).toEqual([...BOSS_IDS].sort());
    expect(Object.values(shown)).not.toContain(false);
  });
});

describe('the five bosses of a run', () => {
  const seeds = Array.from({ length: 2000 }, (_, i) => `poker:free:${i.toString(36)}`);

  it('are different, start easy and never end with one that is barred for the deck', () => {
    for (const deckId of DECK_IDS) {
      const lasts = new Set<BossId>();
      for (const seed of seeds) {
        const bosses = bossesFor(seed, deckId);
        expect(bosses).toHaveLength(5);
        expect(new Set(bosses).size).toBe(5);
        expect(bossOf(bosses[0]!).first).toBe(true);
        expect(bossOf(bosses[4]!).last).toBe(true);
        lasts.add(bosses[4]!);
      }
      // Dusk never ends with Fog, Ember never with Mirrors; every other last boss comes.
      const allowed = BOSS_IDS.filter((id) => bossOf(id).last && !NEVER_LAST[deckId]?.includes(id));
      expect([...lasts].sort(), deckId).toEqual(allowed.sort());
    }
    expect(NEVER_LAST).toEqual({ dusk: ['fog'], ember: ['mirrors'] });
  });

  // The prototype behind the balance of the contract draws the same ones.
  it('stay the same for a seed', () => {
    expect(bossesFor('poker:2027-02-01', 'meadow')).toEqual([
      'short',
      'mirrors',
      'tunnel',
      'sleepy',
      'echo',
    ]);
    expect(bossesFor('poker:2027-02-01', 'dusk')).toEqual([
      'short',
      'mirrors',
      'tunnel',
      'sleepy',
      'echo',
    ]);
  });

  it('come in every third round', () => {
    const at = (round: number) => bossAt('poker:2027-02-01', 'sky', round);
    const bosses = bossesFor('poker:2027-02-01', 'sky');
    expect([3, 6, 9, 12, 15].map(at)).toEqual(bosses);
    for (const round of [1, 2, 4, 5, 7, 8, 10, 11, 13, 14]) expect(at(round)).toBeNull();
  });
});
