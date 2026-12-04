import { describe, expect, it } from 'vitest';
import {
  BOSS_FLOORS,
  ELITE_LEVEL_BONUS,
  LEVEL_CAP,
  TOTAL_FLOORS,
  chimeraChance,
  foeLevel,
  generateFloorChoices,
  generateFoe,
  generateRewards,
  generateShop,
  isBossFloor,
  tougherTier,
} from './spire';
import {
  RELICS,
  applyRelicsToTeam,
  coinMultiplier,
  relicById,
  rewardChoiceBonus,
  type RelicId,
} from './relics';
import { defaultMeta, recordChimeraWin, recordRun } from './meta';
import type { Battler } from '../engine';

function mon(name: string, item?: Battler['item']): Battler {
  return {
    id: 1,
    name,
    level: 50,
    types: ['normal'],
    stats: {
      hp: 100,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    },
    moves: [],
    item,
  };
}

describe('spire generation', () => {
  it('is deterministic for a seed + floor', () => {
    const a = generateFloorChoices(3, 'seed-x');
    const b = generateFloorChoices(3, 'seed-x');
    expect(b).toEqual(a);
  });

  it('offers a single boss on boss floors and choices otherwise', () => {
    for (const f of BOSS_FLOORS) {
      const choices = generateFloorChoices(f, 's');
      expect(choices).toHaveLength(1);
      expect(choices[0]!.type).toBe('boss');
      expect(choices[0]!.foe?.boss).toBe(true);
    }
    const normal = generateFloorChoices(2, 's');
    expect(normal.length).toBeGreaterThan(1);
    expect(normal[0]!.type).toBe('battle');
  });

  it('scales foe level with depth and boss status', () => {
    expect(foeLevel(10, false)).toBeGreaterThan(foeLevel(1, false));
    expect(foeLevel(5, true)).toBeGreaterThan(foeLevel(5, false));
    expect(generateFoe(15, 's', true).aiTier).toBe('elite');
  });

  it('centres the foe curve on the party and caps it at 100', () => {
    expect(foeLevel(1, false, 0, 65)).toBeGreaterThan(50);
    expect(foeLevel(1, false, 0, 65)).toBeLessThan(65);
    expect(foeLevel(1, false, 0, 80)).toBeGreaterThan(foeLevel(1, false, 0, 65));
    for (let f = 1; f <= TOTAL_FLOORS; f++) {
      expect(foeLevel(f, true, 10, 100)).toBeLessThanOrEqual(LEVEL_CAP);
    }
  });

  it('makes elite foes really tougher: more levels, a sharper AI and held items', () => {
    const normal = generateFoe(4, 'e', false, 0);
    const elite = generateFoe(4, 'e', false, 0, { elite: true });
    expect(elite.level).toBe(normal.level + ELITE_LEVEL_BONUS);
    expect(elite.aiTier).toBe(tougherTier(normal.aiTier));
    expect(elite.items).toHaveLength(2);
    expect(elite.elite).toBe(true);
    expect(new Set(elite.species).size).toBe(elite.species.length);
  });

  it('never offers two nodes of the same type (unique node ids)', () => {
    for (let i = 0; i < 60; i++) {
      const choices = generateFloorChoices(3, `dup-${i}`);
      expect(new Set(choices.map((c) => c.id)).size).toBe(choices.length);
    }
  });

  it('names reward payloads and never offers an owned relic', () => {
    const owned = RELICS.slice(0, RELICS.length - 1).map((r) => r.id);
    for (let i = 0; i < 20; i++) {
      for (const r of generateRewards(4, `n${i}`, owned)) {
        if (r.kind === 'relic') {
          expect(owned).not.toContain(r.payload);
          expect(r.label).toBe(relicById(r.payload as RelicId)!.name);
        }
        if (r.kind === 'item') expect(r.label).not.toBe('Held Item');
      }
    }
    expect(generateRewards(4, 's', [], { guaranteeRelic: true })[0]!.kind).toBe('relic');
    const all = RELICS.map((r) => r.id);
    expect(generateRewards(4, 's', all).some((r) => r.kind === 'relic')).toBe(false);
    expect(generateShop(3, 's', all).some((e) => e.kind === 'relic')).toBe(false);
  });

  it('builds rewards, extended by the Type Lens relic', () => {
    expect(generateRewards(4, 's', []).length).toBe(3);
    expect(generateRewards(4, 's', ['type-lens']).length).toBe(4);
  });

  it('stocks a shop with items, a relic and a restore', () => {
    const shop = generateShop(3, 's');
    expect(shop.length).toBeGreaterThanOrEqual(4);
    expect(shop.some((e) => e.kind === 'relic')).toBe(true);
    expect(shop.some((e) => e.kind === 'heal')).toBe(true);
  });

  it('keeps the spire a fixed height', () => {
    expect(TOTAL_FLOORS).toBe(15);
    expect(isBossFloor(TOTAL_FLOORS)).toBe(true);
  });

  it('rolls secret chimera keepers only on late boss floors, deterministically', () => {
    expect(chimeraChance(5)).toBe(0);
    expect(chimeraChance(10)).toBe(25);
    expect(chimeraChance(15)).toBe(40);
    // The first boss and regular fights never splice.
    for (let i = 0; i < 40; i++) {
      expect(generateFoe(5, `s${i}`, true).fusion).toBeUndefined();
      expect(generateFoe(12, `s${i}`, false).fusion).toBeUndefined();
    }
    // Find a summit seed that rolls a chimera — seeded, so stable forever.
    let seed = '';
    for (let i = 0; i < 200 && !seed; i++) {
      if (generateFoe(15, `s${i}`, true).fusion) seed = `s${i}`;
    }
    expect(seed).not.toBe('');
    const foe = generateFoe(15, seed, true);
    expect(foe).toEqual(generateFoe(15, seed, true));
    expect(foe.species).toHaveLength(3); // the fused ace is the 4th slot
    expect(foe.fusion!.head).not.toBe(foe.fusion!.body);
    // The map node teases the splice without spoiling the boss.
    const [node] = generateFloorChoices(15, seed);
    expect(node!.blurb).toContain('stitched');
    // Classic bosses keep the vanilla 4-mon team and blurb.
    let classicSeed = '';
    for (let i = 0; i < 200 && !classicSeed; i++) {
      if (!generateFoe(15, `c${i}`, true).fusion) classicSeed = `c${i}`;
    }
    expect(generateFoe(15, classicSeed, true).species).toHaveLength(4);
    expect(generateFloorChoices(15, classicSeed)[0]!.blurb).not.toContain('stitched');
  });
});

describe('relics', () => {
  it('stacks coin multipliers', () => {
    expect(coinMultiplier([])).toBe(1);
    expect(coinMultiplier(['lucky-coin'])).toBe(1.5);
  });

  it('counts reward bonuses', () => {
    expect(rewardChoiceBonus(['type-lens'])).toBe(1);
  });

  it('applies stat multipliers and grants items to the team', () => {
    const team = [mon('Lead'), mon('Bench', 'leftovers')];
    const boosted = applyRelicsToTeam(team, ['vitamin-boost', 'mega-battery']);
    expect(boosted[0]!.stats.attack).toBe(110); // +10%
    expect(boosted[0]!.item).toBe('choice-specs'); // lead grant (was itemless)
    expect(boosted[1]!.item).toBe('leftovers'); // unchanged (already held)
  });

  it('resolves relic metadata', () => {
    expect(relicById('lucky-coin')?.name).toBe('Lucky Coin');
  });
});

describe('spire meta', () => {
  it('tracks best depth, clears and ascension', () => {
    let meta = defaultMeta();
    meta = recordRun(meta, 7, 120, false);
    expect(meta.bestDepth).toBe(7);
    expect(meta.clears).toBe(0);
    meta = recordRun(meta, 15, 400, true);
    expect(meta.bestDepth).toBe(15);
    expect(meta.clears).toBe(1);
    expect(meta.ascension).toBe(1);
    expect(meta.bankedCoins).toBe(520);
  });

  it('counts chimera wins and carries them through run records', () => {
    let meta = recordChimeraWin(defaultMeta());
    expect(meta.chimeraWins).toBe(1);
    meta = recordRun(meta, 15, 100, true);
    expect(meta.chimeraWins).toBe(1);
    meta = recordChimeraWin(meta);
    expect(meta.chimeraWins).toBe(2);
  });

  it('the shop relic is labelled with the relic it actually sells', () => {
    for (let floor = 1; floor <= 15; floor++) {
      const entry = generateShop(floor, `label-${floor}`).find((e) => e.kind === 'relic')!;
      expect(entry.label).toBe(relicById(entry.payload as RelicId)?.name);
    }
  });
});
