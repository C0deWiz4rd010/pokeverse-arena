/**
 * Tiered battle AI. The engine drives every random choice through a
 * {@link SeededRng}, so AI decisions stay reproducible. Higher tiers think
 * harder:
 *
 * - `basic` mirrors the legacy "power × STAB × effectiveness" pick (but never attacks into an
 *   immunity or an absorbing ability).
 * - `strong` estimates real expected damage (accuracy, recharge, charge turns, recoil and
 *   Explosion's self-KO included), spots guaranteed KOs, values priority finishers and weighs
 *   status / setup / field-control moves — and gives 0 to any that would do nothing (a +6 stat,
 *   an active weather, a maxed hazard, an immune or already statused target).
 * - `elite` adds a one-turn lookahead: what the foe's best attack does back. If the foe KOs
 *   first, only a move that lands before it is worth anything; setup only when it is safe;
 *   healing when it outpaces the incoming damage.
 *
 * Taunt and Assault Vest take status moves out of the pool.
 *
 * `elite` plays fair: of the foe's moves it only knows those already used
 * ({@link BattleSide.revealed}) and assumes a plausible STAB attack for the rest.
 */
import { SeededRng } from '../../core/utils/rng';
import { abilityById } from './abilities';
import type { BattleMove, BattleSide, Field, SideIndex } from './battle-types';
import {
  battlerGrounded,
  computeMoveDamage,
  expectedHits,
  moveEffectiveness,
  sideTypes,
  stabFor,
} from './damage';
import { screenAllowed } from './field-effects';
import { HAZARD_INFO } from './hazards';
import { itemById } from './items';
import { hasOmen } from './omens';
import {
  absorbFor,
  canInflict,
  canUseStatusMoves,
  defenderAbilityFor,
  hitChance,
  isStatusMove,
  ohkoBlocked,
  statusMoveImmune,
} from './move-checks';
import type { BattleRules } from './rules';
import { MAX_STAGE, MIN_STAGE, stageMultiplier, type BoostableStat } from './stat-stages';
import { paralysisSpeedFactor, type StatusCondition } from './status';
import { terrainBlocksPriority } from './terrain';

export type AiTier = 'random' | 'basic' | 'strong' | 'elite';

export interface AiContext {
  readonly attacker: BattleSide;
  readonly defender: BattleSide;
  readonly field: Field;
  readonly rng: SeededRng;
  readonly rules?: BattleRules;
  /** Which side the attacker is (lets the AI read side conditions like screens and hazards). */
  readonly attackerIndex?: SideIndex;
  /** Living Pokémon the defender still has in reserve (entry hazards are useless at 0). */
  readonly defenderBench?: number;
  /** The moves the rules leave open. Set only when an omen blocks some (it changes the dice). */
  readonly allowed?: readonly number[];
}

/** A representative roll for damage estimation (slightly below max). */
const ESTIMATE_ROLL = 0.9;

/** How much putting each status on the foe is worth. */
const STATUS_VALUE: Partial<Record<StatusCondition, number>> = {
  sleep: 40,
  paralysis: 34,
  burn: 34,
  toxic: 34,
  poison: 26,
  freeze: 34,
};

/** Base power of the STAB attack `elite` assumes for a type it has not seen yet. */
const ASSUMED_STAB_POWER = 80;

/** Psychic Terrain stops increased-priority attacks on grounded targets. */
function priorityBlocked(move: BattleMove, ctx: AiContext): boolean {
  return terrainBlocksPriority(
    ctx.field.terrain,
    move.priority ?? 0,
    battlerGrounded(ctx.defender),
  );
}

/** The foe moves the AI has actually seen. */
function revealedMoves(foe: BattleSide): BattleMove[] {
  return (foe.revealed ?? []).flatMap((i) => foe.battler.moves[i] ?? []);
}

/**
 * What `elite` expects the foe to attack with: the seen moves (with PP left) and, while moves
 * are still unknown, one ordinary STAB attack per type it has not shown an attack of.
 */
function expectedFoeAttacks(foe: BattleSide): BattleMove[] {
  const seen = revealedMoves(foe);
  const usable = (foe.revealed ?? [])
    .filter((i) => hasPp(foe, i))
    .flatMap((i) => foe.battler.moves[i] ?? []);
  if (seen.length >= foe.battler.moves.length) return usable;
  const special = foe.battler.stats['special-attack'] > foe.battler.stats.attack;
  const assumed = [...new Set([...foe.battler.types, ...sideTypes(foe)])]
    .filter((type) => !seen.some((m) => !isStatusMove(m) && m.type === type))
    .map(
      (type): BattleMove => ({
        name: 'assumed-stab',
        type,
        power: ASSUMED_STAB_POWER,
        accuracy: 100,
        damageClass: special ? 'special' : 'physical',
      }),
    );
  return [...usable, ...assumed];
}

/** Pick the move index the AI will use this turn (-1 = Struggle, for a Pokémon without moves). */
export function chooseAiMove(ctx: AiContext, tier: AiTier): number {
  const moves = ctx.attacker.battler.moves;
  if (!moves.length) return -1;
  const all = moves.map((_, i) => i);
  const usable = all.filter((i) => hasPp(ctx.attacker, i));
  let pool = usable.length ? usable : all;
  // Taunt / Assault Vest: status moves would just fail — keep them only if nothing else is left.
  if (!canUseStatusMoves(ctx.attacker)) {
    const attacks = pool.filter((i) => !isStatusMove(moves[i]!));
    if (attacks.length) pool = attacks;
  }
  if (ctx.allowed) {
    const open = pool.filter((i) => ctx.allowed!.includes(i));
    if (open.length) pool = open;
  }
  if (tier === 'random') return ctx.rng.pick(pool);

  const threat = tier === 'elite' ? foeThreat(ctx) : null;
  let best = pool[0]!;
  let bestScore = -Infinity;
  for (const i of pool) {
    const move = moves[i]!;
    let score = scoreMove(move, ctx, tier);
    if (threat) score = eliteAdjust(move, score, ctx, threat);
    // Tiny deterministic jitter breaks ties without changing rankings.
    score += ctx.rng.next() * 0.001;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/**
 * Estimated damage a move would deal right now (no crit, representative roll): 0 into a type
 * immunity, an absorbing ability or an Air Balloon; multi-hit moves count their average hits.
 */
export function estimateDamage(move: BattleMove, ctx: AiContext): number {
  if (isStatusMove(move) || priorityBlocked(move, ctx)) return 0;
  const { attacker, defender } = ctx;
  if (absorbFor(attacker, defender, move)) return 0;
  if (moveEffectiveness(move, sideTypes(defender), ctx.rules) === 0) return 0;
  if (move.ohko) return ohkoBlocked(attacker, defender) ? 0 : defender.currentHp;
  if (move.fixedDamage !== undefined) {
    return move.fixedDamage === 'level' ? attacker.battler.level : move.fixedDamage;
  }
  if (move.fractionDamage !== undefined) {
    return Math.max(1, Math.floor(defender.currentHp * move.fractionDamage));
  }
  const foeIndex = ctx.attackerIndex === undefined ? undefined : ctx.attackerIndex === 0 ? 1 : 0;
  const one = computeMoveDamage({
    attacker,
    defender,
    field: ctx.field,
    move,
    crit: false,
    roll: ESTIMATE_ROLL,
    rules: ctx.rules,
    flashFire: attacker.volatiles.flashFire,
    defenderScreens: foeIndex === undefined ? undefined : ctx.field.screens[foeIndex],
  }).damage;
  return Math.floor(one * expectedHits(move));
}

function hasPp(side: BattleSide, i: number): boolean {
  const pp = side.pp[i];
  return pp === undefined || !Number.isFinite(pp) || pp > 0;
}

function scoreMove(move: BattleMove, ctx: AiContext, tier: AiTier): number {
  if (!isStatusMove(move)) return scoreDamaging(move, ctx, tier);
  return scoreStatus(move, ctx, tier);
}

function scoreDamaging(move: BattleMove, ctx: AiContext, tier: AiTier): number {
  const { attacker, defender } = ctx;
  if (priorityBlocked(move, ctx)) return 0;
  if (tier === 'basic') {
    if (absorbFor(attacker, defender, move)) return 0;
    const raw =
      move.power *
      stabFor(attacker.battler, move) *
      moveEffectiveness(move, sideTypes(defender), ctx.rules);
    // Self-KO moves (Explosion) are a last resort even for the simplest AI: only when low.
    if (move.selfKo && attacker.currentHp > attacker.maxHp * 0.35) return raw * 0.1;
    return raw;
  }
  const dmg = estimateDamage(move, ctx);
  const hp = Math.max(1, defender.currentHp);
  const ko = dmg >= defender.currentHp;
  let score = Math.min(1, dmg / hp) * 100;
  if (ko) {
    score += 60; // guaranteed-ish KO
    if ((move.priority ?? 0) > 0) score += 25; // finish before they can act
  }
  // Expected value: a 70 %-accurate move is worth 70 % of a sure hit.
  score *= hitChance(move, attacker, defender) / 100;
  // A recharge turn or a visible charge turn is a lost turn (unless the hit ends it).
  if (move.recharge && !ko) score *= 0.6;
  const charging =
    move.charge &&
    move.charge.skipWeather !== ctx.field.weather &&
    attacker.volatiles.charging === null;
  if (charging) score *= 0.5;
  // Recoil and self-drops cost the user something.
  if (move.recoil) score -= ((Math.min(dmg, hp) * move.recoil) / attacker.maxHp) * 50;
  if (move.recoilMaxHp) score -= move.recoilMaxHp * 50;
  if (move.selfEffect && !ko) score -= 3 * sumNegative(move.selfEffect.boosts);
  // Explosion: only as a last resort that takes the foe down with it.
  if (move.selfKo) {
    const low = attacker.currentHp / attacker.maxHp <= 0.35;
    score = ko && low ? score : score * 0.25 - 20;
  }
  return score;
}

function scoreStatus(move: BattleMove, ctx: AiContext, tier: AiTier): number {
  if (tier === 'basic') return 1; // legacy AI barely values status moves
  const { attacker, defender, field } = ctx;
  const hpFrac = attacker.currentHp / attacker.maxHp;
  const aimed = aimedAtFoe(move);
  const foeIndex = ctx.attackerIndex === undefined ? undefined : ctx.attackerIndex === 0 ? 1 : 0;
  // Moves aimed at the foe that cannot work at all: an immunity, an absorber, a Substitute.
  if (aimed) {
    const prankster = abilityById(attacker.battler.ability)?.prankster === true;
    if (statusMoveImmune(move, defender, ctx.rules, prankster)) return 0;
    if (absorbFor(attacker, defender, move)) return 0;
    if (defender.volatiles.substitute > 0 && !move.flags?.sound) return 0;
  }
  let score = 0;

  const noHealing = hasOmen(ctx.rules, 'no-healing');
  if (noHealing && (move.healing || move.selfStatus === 'sleep')) {
    // Dry Spell: healing does nothing.
  } else if (move.selfStatus === 'sleep') {
    // Rest: a full heal for two turns asleep — only worth it when badly hurt.
    if (hpFrac < 0.4 && attacker.status !== 'sleep') score += (1 - hpFrac) * 70;
  } else if (move.healing && hpFrac < 0.65) {
    score += (1 - hpFrac) * 80;
  }

  if (move.boosts) {
    if (move.target === 'opponent') score += scoreFoeBoosts(move.boosts, ctx);
    else if (hpFrac > 0.55) score += roomToBoost(move.boosts, attacker) * 16;
  }

  const inflicts = move.inflictStatus;
  if (inflicts && inflicts !== 'none' && canInflict(defender, inflicts, field, attacker)) {
    score += STATUS_VALUE[inflicts] ?? 0;
  }

  if (move.setsWeather && field.weather !== move.setsWeather) score += 24;
  if (move.setsTerrain && field.terrain !== move.setsTerrain) score += 24;
  if (move.setsHazard && (ctx.defenderBench ?? 1) > 0) {
    const layers = foeIndex === undefined ? 0 : field.hazards[foeIndex][move.setsHazard];
    if (layers < HAZARD_INFO[move.setsHazard].maxLayers) score += 24;
  }

  const me = ctx.attackerIndex;
  const foeMoves = tier === 'elite' ? revealedMoves(defender) : defender.battler.moves;
  const foeHasStatusPlan = foeMoves.some(
    (m) => m.power <= 0 && (m.healing || m.boosts || m.setsHazard),
  );
  if (
    move.setsScreen &&
    me !== undefined &&
    ctx.field.screens[me][move.setsScreen] === 0 &&
    screenAllowed(move.setsScreen, field.weather)
  ) {
    score += hpFrac > 0.5 ? 30 : 12;
  }
  if (move.setsTailwind && me !== undefined && ctx.field.tailwind[me] === 0) score += 26;
  if (move.setsTrickRoom) {
    const slower = attacker.battler.stats.speed < defender.battler.stats.speed;
    score += (ctx.field.trickRoom > 0 ? !slower : slower) ? 30 : -20;
  }
  if (move.substitute && attacker.volatiles.substitute === 0 && hpFrac > 0.6) score += 22;
  if (move.taunt && defender.volatiles.taunt === 0 && foeHasStatusPlan) score += 28;
  if (move.encore && defender.volatiles.lastMove !== null && !defender.volatiles.encore) {
    const last = defender.battler.moves[defender.volatiles.lastMove];
    if (last && (last.power <= 0 || last.damageClass === 'status')) score += 30;
  }
  if (move.leechSeed && !defender.volatiles.leechSeed && !sideTypes(defender).includes('grass')) {
    score += 28;
  }
  if (move.inflictConfusion && defender.volatiles.confusionTurns === 0) score += 22;
  if (move.protect && hpFrac < 0.4) score += 10;

  return score;
}

/** Status moves that act on the foe (Protect, Substitute and immunities apply to them). */
function aimedAtFoe(move: BattleMove): boolean {
  if (move.target === 'self') return false;
  return !!(
    move.inflictStatus ||
    move.inflictConfusion ||
    move.taunt ||
    move.encore ||
    move.leechSeed ||
    (move.boosts && move.target === 'opponent')
  );
}

/** Stages a self-boost can still add (0 at +6), counting only stats the user can make use of. */
function roomToBoost(boosts: Partial<Record<BoostableStat, number>>, side: BattleSide): number {
  const moves = side.battler.moves;
  const usesPhysical = moves.some((m) => !isStatusMove(m) && m.damageClass === 'physical');
  const usesSpecial = moves.some((m) => !isStatusMove(m) && m.damageClass === 'special');
  let room = 0;
  for (const stat of Object.keys(boosts) as BoostableStat[]) {
    const delta = boosts[stat] ?? 0;
    if (delta <= 0) continue;
    if (stat === 'attack' && !usesPhysical) continue;
    if (stat === 'special-attack' && !usesSpecial) continue;
    room += Math.max(0, Math.min(delta, MAX_STAGE - side.stages[stat]));
  }
  return room;
}

/** Stat changes aimed at the foe: drops by the room left, boosts (Swagger) count against. */
function scoreFoeBoosts(boosts: Partial<Record<BoostableStat, number>>, ctx: AiContext): number {
  const { attacker, defender } = ctx;
  const clearBody = defenderAbilityFor(attacker, defender)?.clearBody === true;
  let score = 0;
  for (const stat of Object.keys(boosts) as BoostableStat[]) {
    const delta = boosts[stat] ?? 0;
    if (delta > 0) score -= delta * 8;
    else if (delta < 0 && !clearBody) {
      score += Math.max(0, Math.min(-delta, defender.stages[stat] - MIN_STAGE)) * 6;
    }
  }
  return score;
}

function sumNegative(boosts: Partial<Record<BoostableStat, number>>): number {
  return Object.values(boosts).reduce<number>((sum, v) => sum + Math.max(0, -(v ?? 0)), 0);
}

/* ------------------------------------------------------------ elite lookahead */

/** The foe's best answer next turn: its strongest attack on us and whether it is priority. */
interface Threat {
  readonly damage: number;
  readonly priority: number;
  /** The foe moves before a priority-0 move of ours (speed, Trick Room). */
  readonly outspeeds: boolean;
}

function foeThreat(ctx: AiContext): Threat {
  const back: AiContext = {
    ...ctx,
    attacker: ctx.defender,
    defender: ctx.attacker,
    attackerIndex: ctx.attackerIndex === undefined ? undefined : ctx.attackerIndex === 0 ? 1 : 0,
  };
  let damage = 0;
  let priority = 0;
  for (const m of expectedFoeAttacks(ctx.defender)) {
    const d = estimateDamage(m, back) * (hitChance(m, ctx.defender, ctx.attacker) / 100);
    if (d > damage) {
      damage = d;
      priority = m.priority ?? 0;
    }
  }
  const mine = approxSpeed(ctx.attacker, ctx.field, ctx.attackerIndex);
  const theirs = approxSpeed(ctx.defender, ctx.field, back.attackerIndex);
  const outspeeds = ctx.field.trickRoom > 0 ? theirs <= mine : theirs >= mine;
  return { damage, priority, outspeeds };
}

/** Speed as the engine orders it: stages, paralysis, Choice Scarf, weather abilities, Tailwind. */
function approxSpeed(side: BattleSide, field: Field, index: SideIndex | undefined): number {
  let spe = side.battler.stats.speed * stageMultiplier('speed', side.stages.speed);
  spe *= paralysisSpeedFactor(side.status);
  const item = itemById(side.battler.item);
  if (item?.statMultiplier?.stat === 'speed') spe *= item.statMultiplier.factor;
  const ability = abilityById(side.battler.ability);
  if (ability?.weatherSpeed && ability.weatherSpeed === field.weather) spe *= 2;
  if (index !== undefined && field.tailwind[index] > 0) spe *= 2;
  return spe;
}

/** Whether our move lands before the foe's best attack. */
function movesFirst(move: BattleMove, ctx: AiContext, threat: Threat): boolean {
  const prankster =
    abilityById(ctx.attacker.battler.ability)?.prankster === true && isStatusMove(move);
  const mine = (move.priority ?? 0) + (prankster ? 1 : 0);
  if (mine !== threat.priority) return mine > threat.priority;
  return !threat.outspeeds;
}

/**
 * One-turn lookahead on top of the strong-tier score: if the foe's best attack KOs first, only a
 * move that lands before it counts; setting up is only worth it while the foe cannot hurt us
 * much; healing pays when it outpaces the incoming damage; Protect buys a turn under threat.
 */
function eliteAdjust(move: BattleMove, score: number, ctx: AiContext, threat: Threat): number {
  const me = ctx.attacker;
  const foeKosMe = threat.damage >= me.currentHp;
  const first = movesFirst(move, ctx, threat);
  if (move.protect) return foeKosMe && me.volatiles.protectCount === 0 ? score + 25 : score;
  if (score <= 0) return score; // a move that does nothing stays at nothing
  if (move.boosts && move.target !== 'opponent') {
    // Setting up into a KO is pointless; setting up while the foe barely scratches us is ideal.
    if (foeKosMe) return 0;
    return threat.damage < me.currentHp * 0.35 ? score + 20 : score * 0.3;
  }
  if (foeKosMe && !first) return score * 0.25; // we would never get to act
  if (!isStatusMove(move)) {
    const ko = estimateDamage(move, ctx) >= ctx.defender.currentHp;
    return ko && first ? score + 40 : score;
  }
  if (move.healing && move.selfStatus === undefined) {
    const heal = me.maxHp * move.healing;
    if (threat.damage < me.currentHp + heal && threat.damage >= me.currentHp * 0.5) score += 20;
  }
  return score;
}
