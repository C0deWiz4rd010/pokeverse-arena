/**
 * Compares the kits on paper, where the bots need minutes to play them: all four attacks used
 * whenever they are ready, everything hits. Boons, movement and most type effects are not counted,
 * so this only catches a kit that starts far behind.
 */
import type { PokemonType } from '../../../core/utils/type-chart';
import { CRIT_CHANCE, CRIT_MULTIPLIER, damageRange } from '../../engine/damage';
import { SHAPE_HITS, SHAPE_SHARE, typeEffect } from '../damage';
import { TICK_RATE, idiv } from '../fixed';
import { kitOf, riftStats } from '../kit';
import type { Kit, MoveShape } from '../types';
import { BOSSES, KITS } from './kits';
import { speciesBase } from './rift-data';

/** What one cast deals in all, against one foe. */
const shapeFactor = (shape: MoveShape): number => (SHAPE_SHARE[shape] * SHAPE_HITS[shape]) / 1000;

interface Target {
  readonly types: readonly PokemonType[];
  readonly stats: Kit['stats'];
}

/** Mean damage per second against a boss. */
function damagePerSecond(kit: Kit, target: Target): number {
  const { defense, 'special-defense': spDef } = target.stats;
  let sum = 0;
  for (const move of kit.moves) {
    if (move.power === 0) continue;
    const range = damageRange({
      level: 50,
      power: move.power,
      attack: kit.stats[move.special ? 'special-attack' : 'attack'],
      defense: idiv(defense + spDef, 2),
      stab: kit.types.includes(move.type) ? 1.5 : 1,
      typeEffectiveness: typeEffect(move.type, target.types, 'boss'),
      crit: false,
    });
    const mean = range.reduce((total, damage) => total + damage, 0) / range.length;
    const crits = 1 + CRIT_CHANCE * (CRIT_MULTIPLIER - 1);
    const casts = TICK_RATE / (move.cooldown + move.windup);
    sum += mean * crits * shapeFactor(move.shape) * casts;
  }
  return sum;
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return (sorted[Math.ceil(half) - 1]! + sorted[Math.floor(half)]!) / 2;
};

/** Per kit the seconds for each boss, in the order of BOSSES. */
const seconds = KITS.map((def) => {
  const kit = kitOf(def.species)!;
  return BOSSES.map((boss) => {
    const { types, base } = speciesBase(boss.species)!;
    return boss.hp / damagePerSecond(kit, { types, stats: riftStats(base) });
  });
});

describe('the kits on paper', () => {
  // In played fights 1.6 × the median is allowed. The rest is room for what paper leaves out.
  it('need at most 1.5 times the median for a boss', () => {
    const slow = BOSSES.flatMap((boss, at) => {
      const middle = median(seconds.map((row) => row[at]!));
      return KITS.filter((_, i) => seconds[i]![at]! > 1.5 * middle).map(
        (def) => `${def.slug} against ${boss.slug}`,
      );
    });
    expect(slow).toEqual([]);
  });

  it('need at most 1.35 times the median for all three bosses together', () => {
    const totals = seconds.map((row) => row.reduce((sum, s) => sum + s, 0));
    const limit = 1.35 * median(totals);
    expect(KITS.filter((_, i) => totals[i]! > limit).map((def) => def.slug)).toEqual([]);
  });
});
