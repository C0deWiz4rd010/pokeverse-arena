/** Omens: rule twists that apply to both sides of a battle. */
import { SeededRng } from '../../core/utils/rng';
import type { BattleRules } from './rules';

export type OmenId =
  | 'mirror-sky'
  | 'backwards-clock'
  | 'open-crystals'
  | 'weak-spots'
  | 'no-repeat'
  | 'minefield'
  | 'no-healing';

/** Name and one-sentence rule as shown to the player (English i18n keys). */
export const OMENS: Readonly<Record<OmenId, { name: string; text: string }>> = {
  'mirror-sky': { name: 'Mirror Sky', text: 'Strong and weak type matchups are swapped.' },
  'backwards-clock': { name: 'Backwards Clock', text: 'Slower Pokémon move first.' },
  'open-crystals': {
    name: 'Open Crystals',
    text: 'Every Pokémon starts as its crystal (Tera) type only.',
  },
  'weak-spots': {
    name: 'Weak Spots',
    text: 'Super-effective hits deal full damage, all others half.',
  },
  'no-repeat': {
    name: 'Stage Fright',
    text: 'No Pokémon can use the same move twice in a row.',
  },
  minefield: { name: 'Minefield', text: 'Both sides start with Stealth Rock and Spikes.' },
  'no-healing': { name: 'Dry Spell', text: 'Nothing restores HP.' },
};

export const OMEN_IDS = Object.keys(OMENS) as OmenId[];

/** An omen id from untrusted data (a save), or null for one this version does not know. */
export function parseOmenId(value: unknown): OmenId | null {
  return OMEN_IDS.find((id) => id === value) ?? null;
}

export function hasOmen(rules: Pick<BattleRules, 'omens'> | undefined, id: OmenId): boolean {
  return rules?.omens?.includes(id) === true;
}

/** The match rules of one omen; Mirror Sky also flips the type chart the UI reads. */
export function omenRules(id: OmenId): BattleRules {
  return id === 'mirror-sky' ? { omens: [id], inverse: true } : { omens: [id] };
}

/**
 * The omen a seed draws. Exclusions shrink the pool before the pick, so a run with fixed
 * exclusions always meets the same omen. Null only when everything is excluded.
 */
export function omenFor(seed: string, excluded: readonly OmenId[] = []): OmenId | null {
  const pool = OMEN_IDS.filter((id) => !excluded.includes(id));
  return pool.length ? new SeededRng(seed).pick(pool) : null;
}
