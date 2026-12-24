import type { PokemonType } from '../../core/utils/type-chart';

/** Where a battle was fought, in the order the diary lists the modes. */
export const BATTLE_MODES = [
  'quick',
  'daily',
  'arena',
  'gauntlet',
  'tournament',
  'spire',
  'odyssey',
  'adventure',
] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];

/** A decided battle. A battle that was left or escaped from is never reported. */
export interface BattleReport {
  readonly kind: 'battle';
  readonly mode: BattleMode;
  readonly won: boolean;
  /** A wild battle counts in the numbers, but not as one of the last battles or in the streak. */
  readonly wild: boolean;
  readonly turns: number;
  /** The player's Pokémon that were on the field; ids of forms and fusions are ignored later. */
  readonly used: readonly number[];
  readonly usedTypes: readonly PokemonType[];
  /** The opponents that were on the field. */
  readonly foes: readonly number[];
  readonly foeTypes: readonly PokemonType[];
}

/** The player opened the page of a species. */
export interface SeenReport {
  readonly kind: 'seen';
  readonly dex: number;
}

/** A Pokémon of the player evolved into this species. */
export interface EvolveReport {
  readonly kind: 'evolve';
  readonly to: number;
}

/** What a page or a mode reports the moment something is decided. */
export type ProgressEvent = BattleReport | SeenReport | EvolveReport;

interface Fighter {
  readonly id: number;
  readonly types: readonly PokemonType[];
}

/** Build the report of a battle from the Pokémon that were on the field. */
export function battleReport(
  battle: Pick<BattleReport, 'mode' | 'won' | 'turns'> & {
    readonly wild?: boolean;
    readonly used: Iterable<Fighter>;
    readonly foes: Iterable<Fighter>;
  },
): BattleReport {
  const used = [...battle.used];
  const foes = [...battle.foes];
  return {
    kind: 'battle',
    mode: battle.mode,
    won: battle.won,
    wild: battle.wild ?? false,
    turns: battle.turns,
    used: used.map((f) => f.id),
    usedTypes: used.flatMap((f) => f.types),
    foes: foes.map((f) => f.id),
    foeTypes: foes.flatMap((f) => f.types),
  };
}
