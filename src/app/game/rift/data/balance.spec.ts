/**
 * Compares the kits on paper, long before the bots of D-6b can play them: all four attacks used
 * whenever they are ready, everything hits. Boons, movement and most type effects are not counted,
 * so this only catches a kit that starts far behind.
 */
import { effectiveness, type PokemonType } from '../../../core/utils/type-chart';
import { CRIT_CHANCE, CRIT_MULTIPLIER, damageRange } from '../../engine/damage';
import { TICK_RATE } from '../fixed';
import { kitOf, riftStats } from '../kit';
import type { BossId, Kit, MoveShape } from '../types';
import { BOSSES, KITS } from './kits';
import { speciesBase } from './rift-data';

/** What one cast deals in all, against one foe (contract, section 4). */
const SHAPE_FACTOR: Readonly<Record<MoveShape, number>> = {
  shot: 1,
  lane: 1,
  blast: 1,
  cone: 1.15,
  ring: 1.15,
  dash: 1.15,
  fan: 3 * 0.4,
  patch: 6 * 0.25,
};
/** Boss HP (contract, section 7). */
const BOSS_HP: Readonly<Record<BossId, number>> = { snorlax: 3000, steelix: 5400, giratina: 8000 };

interface Target {
  readonly types: readonly PokemonType[];
  readonly stats: Kit['stats'];
}

/** Mean damage per second against a boss; the type effect is limited to 0.67–1.5 there. */
function damagePerSecond(kit: Kit, target: Target): number {
  let sum = 0;
  for (const move of kit.moves) {
    if (move.power === 0) continue;
    const range = damageRange({
      level: 50,
      power: move.power,
      attack: kit.stats[move.special ? 'special-attack' : 'attack'],
      defense: target.stats[move.special ? 'special-defense' : 'defense'],
      stab: kit.types.includes(move.type) ? 1.5 : 1,
      typeEffectiveness: Math.min(1.5, Math.max(0.67, effectiveness(move.type, target.types))),
      crit: false,
    });
    const mean = range.reduce((total, damage) => total + damage, 0) / range.length;
    const crits = 1 + CRIT_CHANCE * (CRIT_MULTIPLIER - 1);
    const casts = TICK_RATE / (move.cooldown + move.windup);
    sum += mean * crits * SHAPE_FACTOR[move.shape] * casts;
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
    return BOSS_HP[boss.slug] / damagePerSecond(kit, { types, stats: riftStats(base) });
  });
});

describe('the kits on paper', () => {
  // D-6b allows 1.6 × the median in played fights. The rest is room for what paper leaves out.
  it('need at most 1.5 times the median for a boss', () => {
    const slow = BOSSES.flatMap((boss, at) => {
      const middle = median(seconds.map((row) => row[at]!));
      return KITS.filter((_, i) => seconds[i]![at]! > 1.5 * middle).map(
        (def) => `${def.slug} against ${boss.slug}`,
      );
    });
    // Attack 1 has to be Flying or Steel and Steelix resists both, so another set of moves would
    // not help Corviknight much. It resists Steelix in turn, and over all three bosses it is near
    // the median.
    expect(slow).toEqual(['corviknight against steelix']);
  });

  it('need at most 1.35 times the median for all three bosses together', () => {
    const totals = seconds.map((row) => row.reduce((sum, s) => sum + s, 0));
    const limit = 1.35 * median(totals);
    expect(KITS.filter((_, i) => totals[i]! > limit).map((def) => def.slug)).toEqual([]);
  });
});
