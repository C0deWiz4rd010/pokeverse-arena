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

/** What else can be finished on a day, besides battles and catches. */
export const ACTIVITIES = [
  'daybook',
  'contest',
  'type-train',
  'safari',
  'poker',
  'hatchery',
  'rift',
] as const;
export type Activity = (typeof ACTIVITIES)[number];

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

/**
 * The player caught a wild Pokémon. Gifts, recruits and evolutions are no catches. Which species
 * the player owns is kept by the collection; the diary only counts.
 */
export interface CatchReport {
  readonly kind: 'catch';
  readonly dex: number;
}

/**
 * A Daybook page, a contest, a round of type training, a Safari Expedition, a run of Dex Poker, of the
 * Hatchery or of Rift Hunter was finished, with any result. In the last three a run that was given up
 * is none, and neither is one of the Hatchery in which no client got anything.
 */
export interface ActivityReport {
  readonly kind: 'activity';
  readonly what: Activity;
}

/** What a page or a mode reports the moment something is decided. */
export type ProgressEvent = BattleReport | SeenReport | EvolveReport | CatchReport | ActivityReport;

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
