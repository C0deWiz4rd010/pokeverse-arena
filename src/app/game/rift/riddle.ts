/**
 * The riddle rooms (`docs/rift-contract.md`, section 7): one question on the type chart, three
 * answers, exactly one of them right. Every question comes from the chart of the app, so it is true
 * in the fights too.
 */
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES, singleEffectiveness, type PokemonType } from '../../core/utils/type-chart';
import { idiv } from './fixed';
import { ROOMS_PER_ZONE } from './map';
import type { RiftState } from './types';

export interface Riddle {
  /** Which type hits `target` for double, for half, or not at all? */
  readonly ask: 'double' | 'half' | 'none';
  readonly target: PokemonType;
  /** Attacking types. */
  readonly answers: readonly [PokemonType, PokemonType, PokemonType];
  readonly right: 0 | 1 | 2;
}

const EFFECT: Readonly<Record<Riddle['ask'], number>> = { double: 2, half: 0.5, none: 0 };
const ASKS = Object.keys(EFFECT) as readonly Riddle['ask'][];

/** Attacking types that fit the question. */
function rightOnes(ask: Riddle['ask'], target: PokemonType): PokemonType[] {
  return POKEMON_TYPES.filter((type) => singleEffectiveness(type, target) === EFFECT[ask]);
}

/** Those that do not. No effect at all is also "less than half", so it is no answer to that. */
function wrongOnes(ask: Riddle['ask'], target: PokemonType): PokemonType[] {
  return POKEMON_TYPES.filter((type) => {
    const effect = singleEffectiveness(type, target);
    return effect !== EFFECT[ask] && !(ask === 'half' && effect === 0);
  });
}

/**
 * The riddle of this room. The three zones ask the three questions in an order of their own, so no
 * riddle comes twice in a run.
 */
export function riddleOf({ room }: Pick<RiftState, 'room'>, seed: string): Riddle {
  const order = new SeededRng(`${seed}:riddle:0`).shuffle(ASKS);
  const ask = order[idiv(room, ROOMS_PER_ZONE) % order.length]!;
  const rng = new SeededRng(`${seed}:riddle:${room}`);
  // Nothing hits Normal for half, and only seven types are safe from another one.
  const target = rng.pick(POKEMON_TYPES.filter((type) => rightOnes(ask, type).length > 0));
  const answer = rng.pick(rightOnes(ask, target));
  const [one, two] = rng.shuffle(wrongOnes(ask, target)) as [PokemonType, PokemonType];
  const answers = rng.shuffle([answer, one, two]) as [PokemonType, PokemonType, PokemonType];
  return { ask, target, answers, right: answers.indexOf(answer) as 0 | 1 | 2 };
}
