/** Which types cannot get which status. Apart from `status.ts`, because Rift Hunter needs only this. */
import type { PokemonType } from '../../core/utils/type-chart';
import type { StatusCondition } from './status';

/** Type immunities to being inflicted with a status. */
const STATUS_IMMUNE_TYPES: Partial<Record<StatusCondition, readonly PokemonType[]>> = {
  burn: ['fire'],
  paralysis: ['electric'],
  freeze: ['ice'],
  poison: ['poison', 'steel'],
  toxic: ['poison', 'steel'],
};

/** Whether a defender with these types can be given this status. */
export function canApplyStatus(
  status: StatusCondition,
  defenderTypes: readonly PokemonType[],
  current: StatusCondition,
): boolean {
  if (status === 'none') return false;
  if (current !== 'none') return false; // already has a non-volatile status
  const immune = STATUS_IMMUNE_TYPES[status];
  if (immune && defenderTypes.some((t) => immune.includes(t))) return false;
  return true;
}
