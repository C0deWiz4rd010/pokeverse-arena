/**
 * Role-based moveset and Tera-type picking, shared by the {@link BattlerFactory} (real learnsets)
 * and the tournament CPU builder. Pure: give it converted {@link BattleMove}s and the Pokémon's
 * typing and stats, get four sensible moves back.
 *
 * A set is built like a player would: the best attacks by expected damage (power × accuracy ×
 * STAB × how well the move's class fits the Pokémon's stronger attacking stat, with penalties for
 * recharge, charge turns, recoil and self-KO), picked greedily with a bonus for new type coverage
 * and a penalty for a second move of the same type — plus one utility move (recovery, setup,
 * hazards, status …) when the species has a worthwhile one.
 */
import { POKEMON_TYPES, singleEffectiveness, type PokemonType } from '../../core/utils/type-chart';
import type { Battler, BattleMove } from './battle-types';
import { expectedHits } from './damage';
import { isStatusMove } from './move-checks';
import { isUsefulStatusMove } from './move-convert';

/** What the pickers need to know about the Pokémon. */
export type MovesetOwner = Pick<Battler, 'types' | 'stats'>;

export const MOVESET_SLOTS = 4;
/** Utility moves below this score (plain debuffs such as Growl) never take a slot. */
const MIN_UTILITY_SCORE = 1.5;

/** Power a move is ranked with (fixed-damage moves ≈ 65, one-hit KOs are unreliable). */
function nominalPower(move: BattleMove): number {
  if (move.fixedDamage !== undefined) return 65;
  if (move.fractionDamage !== undefined) return 60;
  if (move.ohko) return 45;
  return move.power;
}

/** Whether the Pokémon hits harder with special moves. */
function prefersSpecial(owner: MovesetOwner): boolean {
  return owner.stats['special-attack'] > owner.stats.attack;
}

/** Expected-damage score of an attack for this Pokémon (0 for status moves). */
export function damagingPickScore(move: BattleMove, owner: MovesetOwner): number {
  if (isStatusMove(move)) return 0;
  const flat = move.fixedDamage !== undefined || move.fractionDamage !== undefined;
  const acc = move.accuracy > 0 ? move.accuracy / 100 : 1;
  const stab = !flat && !move.typeless && owner.types.includes(move.type) ? 1.5 : 1;
  const atk = owner.stats.attack;
  const spa = owner.stats['special-attack'];
  const stat = move.damageClass === 'special' ? spa : atk;
  const fit = flat ? 1 : stat / Math.max(1, atk, spa);
  let score = nominalPower(move) * expectedHits(move) * acc * stab * fit;
  if (move.recharge) score *= 0.5;
  if (move.charge) score *= move.charge.skipWeather ? 0.6 : 0.5;
  if (move.selfKo) score *= 0.1;
  if (move.recoil) score *= 1 - move.recoil * 0.5;
  if (move.selfEffect) {
    const net = Object.values(move.selfEffect.boosts).reduce<number>((s, v) => s + (v ?? 0), 0);
    score *= net < 0 ? 0.92 : 1 + (move.selfEffect.chance / 100) * 0.08;
  }
  if ((move.priority ?? 0) > 0) score *= 1.1;
  if (move.pivot) score *= 1.05;
  if (move.secondary) score *= 1 + Math.min(30, move.secondary.chance) / 300;
  return score;
}

/**
 * How valuable a status move is to carry (0 = useless, ≥ 1.5 earns a slot). With `attacks`, a
 * setup move only counts for the attack classes the set actually uses; without, the Pokémon's
 * stronger attacking stat decides.
 */
export function utilityPickScore(
  move: BattleMove,
  owner: MovesetOwner,
  attacks?: readonly BattleMove[],
): number {
  if (!isUsefulStatusMove(move)) return 0;
  if (move.selfStatus === 'sleep') return 3; // Rest
  if (move.healing && move.healing >= 0.5) return 5;
  if (move.boosts && move.target !== 'opponent') {
    const physical = attacks?.length
      ? attacks.some((m) => m.damageClass === 'physical')
      : !prefersSpecial(owner);
    const special = attacks?.length
      ? attacks.some((m) => m.damageClass === 'special')
      : prefersSpecial(owner);
    let gain = 0;
    for (const [stat, delta] of Object.entries(move.boosts)) {
      if (!delta || delta <= 0) continue;
      const wrongClass =
        (stat === 'attack' && !physical) || (stat === 'special-attack' && !special);
      gain += wrongClass ? delta * 0.4 : delta;
    }
    if (gain >= 2) return 4;
    if (gain >= 1) return 2.5;
    return gain > 0 ? 1 : 0.5;
  }
  if (move.setsHazard) {
    return move.setsHazard === 'stealth-rock' ? 3.5 : move.setsHazard === 'spikes' ? 3 : 2.5;
  }
  if (move.inflictStatus) {
    if (move.inflictStatus === 'sleep') return 3.5;
    return move.inflictStatus === 'poison' ? 2 : 3;
  }
  if (move.setsScreen) return 2.5;
  if (move.substitute || move.leechSeed || move.taunt) return 2;
  if (move.healing) return 2;
  if (move.boosts) return 0.5; // stat drops on the foe only
  return 1.5; // protect, weather, terrain, tailwind, trick room, encore, confusion
}

/** Defending types this attacking type hits super-effectively. */
function coverageOf(type: PokemonType): PokemonType[] {
  return POKEMON_TYPES.filter((def) => singleEffectiveness(type, def) >= 2);
}

/** Greedy best-first pick of attacks with a coverage bonus and a same-type penalty. */
function pickAttacks(
  damaging: readonly BattleMove[],
  owner: MovesetOwner,
  slots: number,
): BattleMove[] {
  const pool = [...damaging];
  const picked: BattleMove[] = [];
  const covered = new Set<PokemonType>();
  while (picked.length < slots && pool.length) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    pool.forEach((m, i) => {
      let score = damagingPickScore(m, owner);
      if (picked.some((p) => p.type === m.type)) score *= 0.55;
      const fresh = m.typeless ? 0 : coverageOf(m.type).filter((t) => !covered.has(t)).length;
      score *= 1 + 0.04 * fresh;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    });
    const [move] = pool.splice(bestIndex, 1);
    if (!move) break;
    picked.push(move);
    if (!move.typeless) for (const t of coverageOf(move.type)) covered.add(t);
  }
  return picked;
}

/**
 * Four moves for a Pokémon from its candidate moves: up to three (or four) attacks by role plus
 * the best utility move. Falls back to utility moves only when nothing can deal damage.
 */
export function pickMoveset(
  candidates: readonly BattleMove[],
  owner: MovesetOwner,
  slots = MOVESET_SLOTS,
): BattleMove[] {
  const unique = [...new Map(candidates.map((m) => [m.name, m] as const)).values()];
  const damaging = unique.filter((m) => !isStatusMove(m) && m.power > 0);
  const status = unique.filter((m) => isStatusMove(m));
  if (damaging.length > 1) {
    // Three attacks, then the utility move that fits them best — if one is worth a slot.
    const core = pickAttacks(damaging, owner, slots - 1);
    const best = rankUtility(status, owner, core)[0];
    if (best && utilityPickScore(best, owner, core) >= MIN_UTILITY_SCORE) return [...core, best];
    return pickAttacks(damaging, owner, slots);
  }
  if (damaging.length) return damaging.slice(0, slots);
  return rankUtility(status, owner).slice(0, slots);
}

/** Useful status moves, best first. */
function rankUtility(
  status: readonly BattleMove[],
  owner: MovesetOwner,
  attacks?: readonly BattleMove[],
): BattleMove[] {
  return status
    .map((m) => ({ m, score: utilityPickScore(m, owner, attacks) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.m);
}

/**
 * The type a Pokémon Terastallizes into: the type of its strongest non-STAB attack (a surprise
 * coverage boost) when that attack is solid, else its primary type (a doubled STAB).
 */
export function pickTeraType(
  owner: Pick<Battler, 'types'>,
  moves: readonly BattleMove[],
): PokemonType | undefined {
  const coverage = moves
    .filter(
      (m) => !isStatusMove(m) && !m.typeless && m.power >= 70 && !owner.types.includes(m.type),
    )
    .sort((a, b) => b.power - a.power)[0];
  return coverage?.type ?? owner.types[0];
}
