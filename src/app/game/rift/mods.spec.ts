/** What a build, comforts, help and risk add up to, and the row of numbers the rules read. */
import { BOON_IDS, BOON_VALUES, FAMILIES, SET_VALUES } from './boons';
import { GIFT, GIFT_IDS, HOLDS, giftsOf } from './gifts';
import { ITEM_IDS, ITEM_VALUES } from './items';
import { COOLDOWN_LEAST, NO_MODS, foldMods } from './mods';
import type { Assist, BoonId, ItemId, Mods, RiskLevel } from './types';

interface Situation {
  readonly boons?: readonly (readonly [BoonId, 1 | 2])[];
  readonly items?: readonly ItemId[];
  readonly comfort?: 0 | 1 | 2 | 3;
  readonly taken?: Assist['damagePct'];
  readonly risk?: RiskLevel;
}

const fold = ({ boons = [], items = [], comfort = 0, taken = 100, risk = 0 }: Situation): Mods =>
  foldMods({
    build: { boons: boons.map(([id, rank]) => ({ id, rank })), items },
    perks: { hp: comfort, rerolls: 0, sparks: 0, items: ['life-orb'] },
    assist: { tempo: 100, warnPct: 100, damagePct: taken },
    risk,
  });

describe('foldMods', () => {
  it('is neutral without anything; unlocked items are not held', () => {
    expect(fold({})).toEqual(NO_MODS);
  });

  it.each<[string, Situation, Partial<Mods>]>([
    ['Grass, passive', { boons: [['grass-passive', 1]] }, { hpPct: 108 }],
    ['Grass, passive ★2', { boons: [['grass-passive', 2]] }, { hpPct: 112 }],
    ['three comforts', { comfort: 3 }, { hpPct: 115 }],
    // Two sources: 108 % of 115 %.
    ['both', { boons: [['grass-passive', 1]], comfort: 3 }, { hpPct: 124 }],
    ['Life Orb', { items: ['life-orb'] }, { damagePct: 100 + ITEM_VALUES['life-orb'] }],
    ['Wide Lens', { items: ['wide-lens'] }, { areaPct: 100 + ITEM_VALUES['wide-lens'] }],
    ['Scope Lens', { items: ['scope-lens'] }, { critPct: ITEM_VALUES['scope-lens'] }],
    ['Quick Claw', { items: ['quick-claw'] }, { cooldownPct: 90 }],
    // One source: added.
    [
      'Quick Claw and Electric, passive',
      { boons: [['electric-passive', 2]], items: ['quick-claw'] },
      { cooldownPct: 100 - BOON_VALUES['electric-passive'][1] - ITEM_VALUES['quick-claw'] },
    ],
    ['Rock, passive', { boons: [['rock-passive', 1]] }, { takenPct: 90 }],
    ['help', { taken: 40 }, { takenPct: 40 }],
    ['Rock, passive, and help', { boons: [['rock-passive', 1]], taken: 40 }, { takenPct: 36 }],
    ['risk 3', { risk: 3 }, { healPct: 100 }],
    ['risk 4', { risk: 4 }, { healPct: 50 }],
    ['risk 5', { risk: 5 }, { healPct: 50 }],
    [
      'two Grass boons and risk 4',
      {
        boons: [
          ['grass-first', 1],
          ['grass-dodge', 1],
        ],
        risk: 4,
      },
      { healPct: 55 },
    ],
  ])('%s', (_name, situation, expected) => {
    expect(fold(situation)).toMatchObject(expected);
  });

  it('never lets cooldowns get shorter than 60 %', () => {
    const worst = 100 - BOON_VALUES['electric-passive'][1] - ITEM_VALUES['quick-claw'];
    const { cooldownPct } = fold({ boons: [['electric-passive', 2]], items: ['quick-claw'] });
    expect(cooldownPct).toBe(Math.max(COOLDOWN_LEAST, worst));
    expect(COOLDOWN_LEAST).toBe(60);
  });

  it('counts different boons for a set, whatever their rank', () => {
    const sets = (...boons: [BoonId, 1 | 2][]) => fold({ boons }).sets;
    expect(sets(['fire-first', 2])).toEqual({});
    expect(sets(['fire-first', 1], ['fire-first', 1])).toEqual({});
    expect(sets(['fire-first', 1], ['fire-dodge', 2])).toEqual({ fire: 2 });
    expect(sets(['fire-first', 1], ['fire-dodge', 1], ['fire-others', 1])).toEqual({ fire: 2 });
    expect(sets(...BOON_IDS.slice(0, 5).map((id): [BoonId, 1] => [id, 1]))).toEqual({ fire: 4 });
  });

  it('takes the higher rank of two alike and every item once', () => {
    const mods = fold({
      boons: [
        ['rock-passive', 2],
        ['rock-passive', 1],
      ],
      items: ['wide-lens', 'wide-lens'],
    });
    expect(mods.boons).toEqual({ 'rock-passive': 2 });
    expect(mods).toMatchObject({ takenPct: 85, items: ['wide-lens'], areaPct: 120 });
  });
});

describe('the row of gifts', () => {
  it('is nothing but zeros without a build', () => {
    expect(giftsOf(NO_MODS).every((value) => value === 0)).toBe(true);
  });

  it('has a place of its own for everything', () => {
    expect(GIFT_IDS).toHaveLength(24 + 12 + 8);
    expect(new Set([...Object.values(GIFT), HOLDS]).size).toBe(GIFT_IDS.length + 1);
  });

  it('holds the numbers of the tables, and set 4 has set 2 as well', () => {
    for (const rank of [1, 2] as const) {
      const row = giftsOf(fold({ boons: BOON_IDS.map((id) => [id, rank]), items: ITEM_IDS }));
      for (const id of BOON_IDS) expect(row[GIFT[id]], id).toBe(BOON_VALUES[id][rank - 1]);
      for (const id of ITEM_IDS) expect(row[GIFT[id]], id).toBe(ITEM_VALUES[id]);
      for (const family of FAMILIES) {
        expect(row[GIFT[`${family}2`]], family).toBe(SET_VALUES[`${family}2`]);
        expect(row[GIFT[`${family}4`]], family).toBe(SET_VALUES[`${family}4`]);
      }
    }
  });

  it('knows which boons hold foes up', () => {
    const holds = BOON_IDS.filter((id) => giftsOf(fold({ boons: [[id, 1]] }))[HOLDS] === 1);
    expect(holds).toEqual([
      'electric-dodge',
      'ice-first',
      'ice-others',
      'water-first',
      'grass-others',
      'rock-others',
    ]);
  });
});
