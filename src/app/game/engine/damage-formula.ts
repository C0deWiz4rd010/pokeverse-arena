/**
 * The bare damage formula, apart from `damage.ts`: Rift Hunter fights with it too, but knows no
 * abilities, held items, weather or terrain, and must not load them.
 */
export const CRIT_MULTIPLIER = 1.5;
export const STAB_MULTIPLIER = 1.5;
/** The 16 equally likely damage rolls: 0.85, 0.86 … 1.00. */
export const DAMAGE_ROLLS: readonly number[] = Array.from({ length: 16 }, (_, i) => (85 + i) / 100);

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
