/** Hides from a fork everything about the foe the player could not know, and guesses it anew. */
import type { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import type { BattleMove, BattleSide, TeamBattle } from '../engine';
import type { Knowledge } from './record';

const STAB_POWER = 90;
const OTHER_POWER = 80;

export function assumedAttack(mon: BattleSide, type: PokemonType, power: number): BattleMove {
  const { stats } = mon.battler;
  return {
    name: 'assumed',
    type,
    power,
    accuracy: 100,
    damageClass: stats['special-attack'] > stats.attack ? 'special' : 'physical',
  };
}

/** Mutates the fork only: battlers are copied before anything on them changes. */
export function applyBelief(tb: TeamBattle, knowledge: Knowledge, rng: SeededRng): void {
  const strike = tb.state.boss?.strike;
  const party = tb.state.parties[1];
  party.forEach((mon, i) => {
    const seen = new Set(mon.revealed ?? []);
    // An announced strike was named out loud.
    if (strike && i === party.length - 1) seen.add(strike.moveIndex);
    const { moves, types } = mon.battler;
    const shown = new Set(moves.filter((m, k) => seen.has(k) && m.power > 0).map((m) => m.type));
    const stab = types.filter((t) => !shown.has(t));
    let guessed = 0;
    const believed = moves.map((move, k) => {
      if (seen.has(k)) return move;
      const own = stab[guessed++];
      mon.pp[k] = Infinity;
      return own
        ? assumedAttack(mon, own, STAB_POWER)
        : assumedAttack(mon, rng.pick(POKEMON_TYPES), OTHER_POWER);
    });
    mon.battler = {
      ...mon.battler,
      moves: believed,
      item: knowledge.items.has(i) ? mon.battler.item : undefined,
      ability: knowledge.onField.has(i) ? mon.battler.ability : undefined,
      teraType: mon.terastallized,
    };
  });
}
