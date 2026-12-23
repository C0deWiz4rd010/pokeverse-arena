/**
 * National Pokédex facts shared by every feature: the highest species number, random picks,
 * the debut generation of a dex number and small sprite URLs. One place to update when a new
 * generation ships.
 */
import { SPRITE_BASE } from '../api/pokeapi-endpoints';

/** Highest National Pokédex number the app knows (Gen 9 ends at #1025). */
export const NATIONAL_DEX_MAX = 1025;

/** Last species number of each generation (index 0 = Gen 1). */
export const GENERATION_LAST_ID: readonly number[] = [151, 251, 386, 493, 649, 721, 809, 905, 1025];

/** Number of main-series generations. */
export const GENERATION_COUNT = GENERATION_LAST_ID.length;

/** Whether `id` is a real National Pokédex number (alternate forms use 10001+). */
export function isNationalDexId(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= NATIONAL_DEX_MAX;
}

/** Highest id of an alternate form (PokéAPI counts them from 10001) the app keeps room for. */
const FORM_ID_MAX = 10400;

/** Whether `id` is a Pokémon a save, a link or a data file may name: a species or a form. */
export function isPokemonId(id: number): boolean {
  return isNationalDexId(id) || (Number.isInteger(id) && id > 10000 && id <= FORM_ID_MAX);
}

/** A random National Pokédex number; pass a seeded `random` for reproducible picks. */
export function randomDexId(random: () => number = Math.random): number {
  return 1 + Math.min(NATIONAL_DEX_MAX - 1, Math.floor(random() * NATIONAL_DEX_MAX));
}

/** Debut generation (1–9) of a National Pokédex number, or 0 for forms / unknown ids. */
export function generationOfDexId(id: number): number {
  if (!isNationalDexId(id)) return 0;
  const gen = GENERATION_LAST_ID.findIndex((last) => id <= last);
  return gen + 1;
}

/** Validate a generation from user input (URL, select): an integer 1–9, else null. */
export function asGeneration(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= GENERATION_COUNT ? n : null;
}

/** The small 96 px game sprite — for thumbnails where the 475 px artwork would be wasted. */
export function spriteUrl(id: number, shiny = false): string {
  return `${SPRITE_BASE}/pokemon/${shiny ? 'shiny/' : ''}${id}.png`;
}
