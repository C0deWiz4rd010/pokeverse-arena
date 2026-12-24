/** Typed access to `rift-data.json`, which `tools/gen-rift-data.mjs` writes from {@link KITS}. */
import type { StatKey } from '../../../core/utils/stat-calculator';
import type { PokemonType } from '../../../core/utils/type-chart';
import type { RawMove } from '../types';
import file from './rift-data.json';

/** Left out of the file to keep it small. */
const USUAL = { priority: 0, hits100: 100, drain: 0, chance: 0 } as const;

type StoredMove = Omit<RawMove, 'slug' | keyof typeof USUAL> &
  Partial<Pick<RawMove, keyof typeof USUAL>>;

interface StoredSpecies {
  readonly types: readonly PokemonType[];
  /** HP, Attack, Defense, Sp. Atk, Sp. Def, Speed. */
  readonly stats: readonly number[];
  /** Playable Pokémon only: the moves the generator found in its learnset. */
  readonly learns?: readonly string[];
}

export interface RiftDataFile {
  readonly moves: Readonly<Record<string, StoredMove>>;
  /** By national dex number. */
  readonly species: Readonly<Record<string, StoredSpecies>>;
}

export const RIFT_DATA = file as unknown as RiftDataFile;

/** Throws for a move nobody in `kits.ts` uses: then the generator was not run. */
export function rawMove(slug: string): RawMove {
  const move = RIFT_DATA.moves[slug];
  if (!move) throw new Error(`rift: no data for move "${slug}", run tools/gen-rift-data.mjs`);
  return { slug, ...USUAL, ...move };
}

export interface SpeciesBase {
  readonly types: readonly PokemonType[];
  readonly base: Readonly<Record<StatKey, number>>;
}

/** Types and base stats as in the games; null for a species that is not in Rift Hunter. */
export function speciesBase(species: number): SpeciesBase | null {
  const entry = RIFT_DATA.species[species];
  if (!entry) return null;
  const [hp, attack, defense, spAtk, spDef, speed] = entry.stats as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  return {
    types: entry.types,
    base: { hp, attack, defense, 'special-attack': spAtk, 'special-defense': spDef, speed },
  };
}
