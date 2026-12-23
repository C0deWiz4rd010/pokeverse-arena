/**
 * Pure damage calculation following the main-series Gen V+ formula, including its step-wise
 * rounding (floor after the crit and the random roll, "pokeRound" for STAB and the modifier
 * chain, floor after the type multiplier) and the 16 discrete damage rolls (85 %–100 %).
 *
 * Every source of randomness (the damage roll, critical hits) is passed in as an explicit
 * argument, so {@link computeDamage} is fully deterministic and easy to unit-test. The battle
 * engines roll those values from the seeded RNG; {@link DAMAGE_ROLLS} and
 * {@link moveDamageRange} expose all 16 outcomes for damage calculators.
 */
import { effectiveness, type PokemonType } from '../../core/utils/type-chart';
import type { Battler, BattleMove, BattleSide, Field, SideIndex } from './battle-types';
import { effectivenessRuled, weatherBoost, type BattleRules } from './rules';
import { stageMultiplier } from './stat-stages';
import { abilityById } from './abilities';
import { hasOmen } from './omens';
import { itemById } from './items';
import { paralysisSpeedFactor } from './status';
import { weatherDamageFactor, weatherDefenseFactor } from './weather';
import { isGrounded, terrainDamageFactor } from './terrain';
import { screenDamageFactor, type Screens } from './field-effects';

export const CRIT_MULTIPLIER = 1.5;
export const STAB_MULTIPLIER = 1.5;
/** Base critical-hit probability (Gen VI+ stage 0). */
export const CRIT_CHANCE = 1 / 24;
/** Lowest and highest damage roll (as fractions of 1; there are 16 steps in between, inclusive). */
export const MIN_ROLL = 0.85;
export const MAX_ROLL = 1;
/** The 16 equally likely damage rolls: 0.85, 0.86 … 1.00. */
export const DAMAGE_ROLLS: readonly number[] = Array.from({ length: 16 }, (_, i) => (85 + i) / 100);
/** Gen 9: moves of the Tera type that end up weaker than this hit with exactly this power. */
export const TERA_POWER_FLOOR = 60;

export interface DamageInput {
  level: number;
  power: number;
  /** Attacker's relevant offensive stat (Atk or SpA). */
  attack: number;
  /** Defender's relevant defensive stat (Def or SpD). */
  defense: number;
  /** 1.5 when the move shares a type with the attacker, else 1 (2 / 2.25 with Tera/Adaptability). */
  stab: number;
  /** Combined type multiplier vs. the defender (0, 0.25, 0.5, 1, 2, 4). */
  typeEffectiveness: number;
  crit: boolean;
  /** Damage roll, one of {@link DAMAGE_ROLLS} (other values are snapped to the nearest step). */
  roll: number;
  /** Sun / rain factor, applied before the crit as in the games. Default 1. */
  weather?: number;
  /** Combined final multiplier (terrain, items, abilities, screens). Default 1. */
  modifier?: number;
}

export interface DamageResult {
  damage: number;
  effectiveness: number;
  crit: boolean;
  stab: number;
}

/** Round half down, as the games do for their 4096-based multipliers. */
export function pokeRound(value: number): number {
  return value - Math.floor(value) > 0.5 ? Math.ceil(value) : Math.floor(value);
}

/** The roll as an integer percentage 85…100. */
function rollPercent(roll: number): number {
  return Math.min(100, Math.max(85, Math.round(roll * 100)));
}

/** Deterministic damage given all inputs (including the random roll). */
export function computeDamage(input: DamageInput): DamageResult {
  const { level, power, attack, defense, stab, typeEffectiveness, crit, roll } = input;
  if (power <= 0 || typeEffectiveness === 0) {
    return { damage: 0, effectiveness: typeEffectiveness, crit, stab };
  }
  let damage =
    Math.floor(Math.floor((Math.floor((2 * level) / 5) + 2) * power * attack) / defense / 50) + 2;
  const weather = input.weather ?? 1;
  if (weather !== 1) damage = pokeRound(damage * weather);
  if (crit) damage = Math.floor(damage * CRIT_MULTIPLIER);
  damage = Math.floor((damage * rollPercent(roll)) / 100);
  if (stab !== 1) damage = pokeRound(damage * stab);
  damage = Math.floor(damage * typeEffectiveness);
  const modifier = input.modifier ?? 1;
  if (modifier !== 1) damage = pokeRound((damage * Math.round(modifier * 4096)) / 4096);
  return { damage: Math.max(1, damage), effectiveness: typeEffectiveness, crit, stab };
}

/** All 16 possible damage values for these inputs, lowest roll first. */
export function damageRange(input: Omit<DamageInput, 'roll'>): number[] {
  return DAMAGE_ROLLS.map((roll) => computeDamage({ ...input, roll }).damage);
}

/** 1.5 if the move's type is one of the attacker's types, else 1 (typeless moves: 1). */
export function stabFor(attacker: Battler, move: BattleMove): number {
  return !move.typeless && attacker.types.includes(move.type) ? STAB_MULTIPLIER : 1;
}

/** A side's current defensive typing: a single Tera type once Terastallized. */
export function sideTypes(side: BattleSide): readonly PokemonType[] {
  return side.terastallized ? [side.terastallized] : side.battler.types;
}

/**
 * STAB for a live side. Terastallizing keeps the original-type STAB, adds STAB for the Tera type
 * and doubles it where the Tera type matches an original type. Adaptability turns 1.5 into 2 and
 * a doubled Tera STAB into 2.25, but after Terastallizing only for the Tera type (Gen 9).
 */
export function stabForSide(side: BattleSide, move: BattleMove): number {
  if (move.typeless) return 1;
  const adaptability = abilityById(side.battler.ability)?.adaptability === true;
  const original = side.battler.types.includes(move.type);
  const tera = side.terastallized;
  if (tera && move.type === tera) {
    if (original) return adaptability ? 2.25 : 2;
    return adaptability ? 2 : STAB_MULTIPLIER;
  }
  if (!original) return 1;
  return adaptability && !tera ? 2 : STAB_MULTIPLIER;
}

/** Type multiplier of a move against a defender's typing (rule-aware; typeless moves hit 1×). */
export function moveEffectiveness(
  move: BattleMove,
  defenderTypes: readonly PokemonType[],
  rules?: BattleRules,
): number {
  if (move.typeless) return 1;
  return rules
    ? effectivenessRuled(move.type, defenderTypes, rules)
    : effectiveness(move.type, defenderTypes);
}

/**
 * Speed after stages, Choice Scarf, weather abilities, Tailwind and paralysis, rounded step by
 * step as in the games. Without `index` Tailwind is not counted. Trick Room never belongs here:
 * it changes the order, not the Speed.
 */
export function sideSpeed(side: BattleSide, field?: Field, index?: SideIndex): number {
  const staged = Math.floor(side.battler.stats.speed * stageMultiplier('speed', side.stages.speed));
  let factor = 1;
  const item = itemById(side.battler.item);
  if (item?.statMultiplier?.stat === 'speed') factor *= item.statMultiplier.factor;
  const weather = abilityById(side.battler.ability)?.weatherSpeed;
  if (weather && weather === field?.weather) factor *= 2;
  if (index !== undefined && field && field.tailwind[index] > 0) factor *= 2;
  return Math.floor(pokeRound(staged * factor) * paralysisSpeedFactor(side.status));
}

/** Average number of strikes of a multi-hit move (2–5 hits: 3.1 in Gen 5+). */
export function expectedHits(move: BattleMove): number {
  if (!move.multiHit) return 1;
  const [min, max] = move.multiHit;
  if (min === 2 && max === 5) return 3.1;
  return (min + max) / 2;
}

/** Base power of a move against a target, resolving weight-, Speed- and HP-based moves. */
export function basePowerOf(
  move: BattleMove,
  attacker: BattleSide,
  defender: BattleSide,
  field?: Field,
  attackerIndex?: SideIndex,
): number {
  const fn = move.powerFn;
  if (!fn) return move.power;
  const userWeight = attacker.battler.weight;
  const targetWeight = defender.battler.weight;
  const foeIndex = attackerIndex === undefined ? undefined : attackerIndex === 0 ? 1 : 0;
  const userSpeed = () => Math.max(1, sideSpeed(attacker, field, attackerIndex));
  const targetSpeed = () => Math.max(1, sideSpeed(defender, field, foeIndex));
  switch (fn) {
    case 'target-weight': {
      if (targetWeight === undefined) return move.power;
      const steps: readonly [number, number][] = [
        [10, 20],
        [25, 40],
        [50, 60],
        [100, 80],
        [200, 100],
      ];
      return steps.find(([limit]) => targetWeight < limit)?.[1] ?? 120;
    }
    case 'weight-ratio': {
      if (userWeight === undefined || !targetWeight) return move.power;
      const ratio = userWeight / targetWeight;
      if (ratio >= 5) return 120;
      if (ratio >= 4) return 100;
      if (ratio >= 3) return 80;
      if (ratio >= 2) return 60;
      return 40;
    }
    case 'gyro-ball':
      return Math.min(150, Math.floor((25 * targetSpeed()) / userSpeed()) + 1);
    case 'electro-ball': {
      const ratio = userSpeed() / targetSpeed();
      if (ratio >= 4) return 150;
      if (ratio >= 3) return 120;
      if (ratio >= 2) return 80;
      if (ratio >= 1) return 60;
      return 40;
    }
    case 'low-hp': {
      const p = Math.floor((48 * attacker.currentHp) / Math.max(1, attacker.maxHp));
      if (p <= 1) return 200;
      if (p <= 4) return 150;
      if (p <= 9) return 100;
      if (p <= 16) return 80;
      if (p <= 32) return 40;
      return 20;
    }
    case 'high-hp':
      return Math.max(1, Math.floor((150 * attacker.currentHp) / Math.max(1, attacker.maxHp)));
  }
}

/**
 * Sheer Force trades a move's *secondary* effects for power: chance riders on the target and
 * self-boosts — but not drawbacks such as Close Combat's or Draco Meteor's drops.
 */
export function sheerForceApplies(move: BattleMove): boolean {
  if (move.secondary) return true;
  const boosts = move.selfEffect ? Object.values(move.selfEffect.boosts) : [];
  return boosts.length > 0 && boosts.every((v) => (v ?? 0) > 0);
}

/** Pick the correct offensive/defensive stats for a move's damage class. */
export function offensiveStat(attacker: Battler, move: BattleMove): number {
  return move.damageClass === 'special' ? attacker.stats['special-attack'] : attacker.stats.attack;
}

export function defensiveStat(defender: Battler, move: BattleMove): number {
  return move.damageClass === 'special'
    ? defender.stats['special-defense']
    : defender.stats.defense;
}

/** Whether a battler is grounded (Flying / Levitate float). */
export function battlerGrounded(side: BattleSide): boolean {
  const ability = abilityById(side.battler.ability);
  const balloon = itemById(side.battler.item)?.airBalloon === true && !side.itemUsed;
  return isGrounded(sideTypes(side)) && ability?.levitate !== true && !balloon;
}

/** Full damage context: two live sides + the field. */
export interface MoveDamageContext {
  readonly attacker: BattleSide;
  readonly defender: BattleSide;
  readonly field: Field;
  readonly move: BattleMove;
  readonly crit: boolean;
  readonly roll: number;
  readonly rules?: BattleRules;
  /** Flash Fire is active on the attacker (boosts its Fire moves). */
  readonly flashFire?: boolean;
  /** Screens up on the defender's side. */
  readonly defenderScreens?: Screens;
  /** The attacker's side: needed to count Tailwind for Gyro Ball and Electro Ball. */
  readonly attackerIndex?: SideIndex;
}

/**
 * The full, context-aware damage pipeline used by the live engine. Folds in stat
 * stages, status (burn), abilities, held items, weather and terrain on top of the
 * pure {@link computeDamage} formula. Crits ignore the attacker's negative
 * offensive stages and the defender's positive defensive stages, as in the games.
 */
export function computeMoveDamage(ctx: MoveDamageContext): DamageResult {
  const { attacker, defender, field, move, crit, roll, rules } = ctx;
  const atk = attacker.battler;
  const def = defender.battler;
  const special = move.damageClass === 'special';

  const typeEff = moveEffectiveness(move, sideTypes(defender), rules);
  const stab = stabForSide(attacker, move);
  if (move.power <= 0 || typeEff === 0) {
    return { damage: 0, effectiveness: typeEff, crit, stab };
  }
  const typed = !move.typeless;

  const atkAbility = abilityById(atk.ability);
  // Mold Breaker ignores the target's ability.
  const defAbility = atkAbility?.moldBreaker ? undefined : abilityById(def.ability);
  const atkItem = itemById(atk.item);
  const defItem = itemById(def.item);

  // ---- Power modifiers ----
  let power = basePowerOf(move, attacker, defender, field, ctx.attackerIndex);
  if (atkAbility?.sheerForce && sheerForceApplies(move)) power *= 1.3;
  if (move.knockOff && def.item && !defender.itemUsed) power *= 1.5;
  if (atkAbility?.technician && power <= 60) power *= 1.5;
  // Power boosts in the games too; the engine applies them at the end of the chain.
  let powerMod = 1;
  if (typed) {
    powerMod *= terrainDamageFactor(
      field.terrain,
      move.type,
      battlerGrounded(attacker),
      battlerGrounded(defender),
    );
    if (atkItem?.typeBoost && atkItem.typeBoost.type === move.type)
      powerMod *= atkItem.typeBoost.factor;
  }
  if (atkItem?.classBoost && atkItem.classBoost.special === special)
    powerMod *= atkItem.classBoost.factor;
  if (atkAbility?.toughClaws && move.flags?.contact) powerMod *= 1.3;
  // Gen 9: a Tera-type move still at 60 or less after every power boost hits with exactly 60.
  // Not for priority, multi-hit or variable-power moves (Low Kick, Gyro Ball, Eruption …).
  if (
    typed &&
    attacker.terastallized === move.type &&
    power * powerMod <= TERA_POWER_FLOOR &&
    (move.priority ?? 0) <= 0 &&
    !move.multiHit &&
    !move.powerFn
  ) {
    power = TERA_POWER_FLOOR;
    powerMod = 1;
  }
  // Blaze and the like raise the attacking stat in the games, so they come after the floor.
  if (
    atkAbility?.pinch &&
    move.type === atkAbility.pinch.type &&
    attacker.currentHp / attacker.maxHp <= 1 / 3
  ) {
    power *= atkAbility.pinch.factor;
  }
  power = Math.max(1, Math.floor(power));

  // ---- Offensive stat ----
  const atkKey = special ? 'special-attack' : 'attack';
  let atkStage = attacker.stages[atkKey];
  if (crit && atkStage < 0) atkStage = 0; // crit ignores the attacker's drops
  if (defAbility?.unaware) atkStage = 0; // Unaware defender ignores the boosts
  let A = atk.stats[atkKey] * stageMultiplier(atkKey, atkStage);
  if (!special && atkAbility?.attackMultiplier) A *= atkAbility.attackMultiplier; // Huge Power: Attack only
  if (atkItem?.statMultiplier?.stat === atkKey) A *= atkItem.statMultiplier.factor;
  if (!special && attacker.status !== 'none') {
    if (atkAbility?.guts) A *= 1.5;
    else if (attacker.status === 'burn') A *= 0.5; // burn halves physical
  }
  A = Math.max(1, Math.floor(A));

  // ---- Defensive stat ----
  const defKey = special ? 'special-defense' : 'defense';
  let defStage = defender.stages[defKey];
  if (crit && defStage > 0) defStage = 0; // crit ignores the defender's boosts
  if (atkAbility?.unaware) defStage = 0; // Unaware attacker ignores the boosts
  let D = def.stats[defKey] * stageMultiplier(defKey, defStage);
  if (defItem?.eviolite && def.canEvolve === true) D *= 1.5; // only the not-fully-evolved
  if (special && defItem?.statMultiplier?.stat === 'special-defense')
    D *= defItem.statMultiplier.factor;
  D *= weatherDefenseFactor(field.weather, sideTypes(defender), special);
  D = Math.max(1, Math.floor(D));

  // ---- Final multiplier chain (weather is applied earlier, before the crit) ----
  const weather = typed ? weatherDamageFactor(field.weather, move.type) : 1;
  let mod = powerMod;
  if (typed) {
    mod *= weatherBoost(move.type, rules); // tournament "Weather Wars" boost
    if (ctx.flashFire && move.type === 'fire') mod *= 1.5;
    if (defAbility?.thickFat && (move.type === 'fire' || move.type === 'ice')) mod *= 0.5;
  }
  if (atkItem?.damageMultiplier) mod *= atkItem.damageMultiplier;
  if (atkItem?.expertBelt && typeEff > 1) mod *= atkItem.expertBelt;
  if (defAbility?.multiscale && defender.currentHp >= defender.maxHp) mod *= 0.5;
  if (ctx.defenderScreens) mod *= screenDamageFactor(ctx.defenderScreens, special, crit);
  if (typeEff <= 1 && hasOmen(rules, 'weak-spots')) mod *= 0.5;

  const result = computeDamage({
    level: atk.level,
    power,
    attack: A,
    defense: D,
    stab,
    typeEffectiveness: typeEff,
    crit,
    roll,
    weather,
    modifier: mod,
  });
  return { ...result, effectiveness: typeEff, stab };
}

/** All 16 damage values a move can roll in this exact situation (lowest first). */
export function moveDamageRange(ctx: Omit<MoveDamageContext, 'roll'>): number[] {
  return DAMAGE_ROLLS.map((roll) => computeMoveDamage({ ...ctx, roll }).damage);
}
