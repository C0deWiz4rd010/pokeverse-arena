import { natureByName } from '../utils/natures';
import type { NatureModifier } from '../utils/stat-calculator';

/**
 * A trainer's saved set for one Pokémon — what the Team Builder stores and every mode that
 * fields the trainer's own team (Arena, Gauntlet …) turns into a battler.
 */
export interface BattlerLoadout {
  readonly id: number;
  readonly nickname?: string;
  readonly ability?: string;
  readonly moves?: readonly string[];
  readonly level?: number;
  /** Nature name as stored ("Jolly"); unknown names are neutral. */
  readonly natureName?: string;
}

/** The loadout in the shape `BattlerFactory.fromLoadout` takes (nature resolved). */
export interface ResolvedLoadout {
  readonly id: number;
  readonly nickname?: string;
  readonly ability?: string;
  readonly moves?: readonly string[];
  readonly level?: number;
  readonly nature?: NatureModifier;
}

/** Resolve the stored nature name into its stat modifier. */
export function resolveLoadout(loadout: BattlerLoadout): ResolvedLoadout {
  const { natureName, ...rest } = loadout;
  return natureName ? { ...rest, nature: natureByName(natureName) } : rest;
}
