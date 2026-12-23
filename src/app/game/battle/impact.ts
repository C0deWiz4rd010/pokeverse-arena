import type { PokemonType } from '../../core/utils/type-chart';

/** How hard a direct hit lands: drives shake, hit stop, number size and sound. */
export type HitEffect = 'immune' | 'resist' | 'neutral' | 'super';
export type HitTier = 'light' | 'solid' | 'heavy' | 'massive';
/** Particle and sound colour shared by several types. */
export type HitFamily = 'ember' | 'splash' | 'bolt' | 'leaf' | 'shard' | 'psy' | 'burst' | 'debris';

export interface HitInput {
  readonly lost: number;
  readonly maxHp: number;
  readonly crit: boolean;
  readonly effectiveness: number;
  readonly ko: boolean;
}

export interface Impact {
  readonly effect: HitEffect;
  readonly tier: HitTier;
  /** Lost HP as a fraction (0–1) of max HP. */
  readonly share: number;
  /** Strength 0–1 of the visual and audible weight. */
  readonly power: number;
  readonly crit: boolean;
  readonly ko: boolean;
  readonly freezeMs: number;
}

/** Pixi particles and the hit sound share one family per type. */
export const TYPE_FAMILY: Readonly<Record<PokemonType, HitFamily>> = {
  fire: 'ember',
  water: 'splash',
  poison: 'splash',
  electric: 'bolt',
  grass: 'leaf',
  bug: 'leaf',
  ice: 'shard',
  psychic: 'psy',
  ghost: 'psy',
  fairy: 'psy',
  dark: 'psy',
  fighting: 'burst',
  normal: 'burst',
  steel: 'burst',
  dragon: 'burst',
  flying: 'burst',
  ground: 'debris',
  rock: 'debris',
};

export function hitEffect(multiplier: number): HitEffect {
  if (multiplier === 0) return 'immune';
  if (multiplier < 1) return 'resist';
  return multiplier >= 2 ? 'super' : 'neutral';
}

const TIERS: readonly HitTier[] = ['light', 'solid', 'heavy', 'massive'];
/** Lost share at which the next tier begins. */
const TIER_FROM = [0.12, 0.33, 0.6] as const;

const round2 = (v: number): number => Math.round(v * 100) / 100;

export function impactOf(input: HitInput): Impact {
  const share = input.maxHp > 0 ? Math.min(1, Math.max(0, input.lost / input.maxHp)) : 0;
  const effect = hitEffect(input.effectiveness);
  const { crit, ko } = input;
  if (effect === 'immune') return { effect, tier: 'light', share, power: 0, crit, ko, freezeMs: 0 };
  const step = TIER_FROM.filter((from) => share >= from).length + (ko ? 1 : 0);
  const big = crit || effect === 'super';
  const power = round2(Math.min(1, share * 1.6 + (big ? 0.3 : 0)));
  return {
    effect,
    tier: TIERS[Math.min(step, TIERS.length - 1)]!,
    share,
    power,
    crit,
    ko,
    freezeMs: Math.round(40 + power * 130),
  };
}
