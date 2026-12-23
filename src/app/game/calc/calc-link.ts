/*
 * The query of `/damage-calc`, which other pages link to.
 * Untrusted: anything outside the whitelist is left out.
 */

import { isPokemonId } from '../../core/utils/dex';

export interface CalcQuery {
  /** Attacker and target: Pokémon ids, 1..1025 or 10001..10400. */
  readonly a?: number;
  readonly d?: number;
  /** Move slug. */
  readonly m?: string;
  /** Attacker from the own team: index 0..5 in the stored roster. */
  readonly slot?: number;
}

/** Plain digits only: no sign, exponent, hex or padding that could smuggle text along. */
function integer(value: string | null): number | undefined {
  return value !== null && /^(0|[1-9]\d{0,4})$/.test(value) ? Number(value) : undefined;
}

function pokemonId(value: string | null): number | undefined {
  const id = integer(value);
  if (id === undefined) return undefined;
  return isPokemonId(id) ? id : undefined;
}

export function parseCalcQuery(get: (key: string) => string | null): CalcQuery {
  const a = pokemonId(get('a'));
  const d = pokemonId(get('d'));
  const move = get('m');
  const slot = integer(get('slot'));
  return {
    ...(a === undefined ? {} : { a }),
    ...(d === undefined ? {} : { d }),
    ...(move !== null && /^[a-z0-9-]{1,40}$/.test(move) ? { m: move } : {}),
    ...(slot === undefined || slot > 5 ? {} : { slot }),
  };
}
