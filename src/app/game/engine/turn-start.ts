/** What happens before the moves of a turn: per-turn flags and Terastallization. */
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

/** Turn start: flinch and Protect only last for the turn they were set. */
export function beginTurn(host: CoreHost): void {
  for (const side of [0, 1] as const) {
    const s = host.active(side);
    s.volatiles.flinch = false;
    s.volatiles.protect = false;
    s.switchedThisTurn = false;
  }
}

/** Terastallize the side's active Pokémon (the host limits it to once per team). */
export function terastallize(host: CoreHost, side: SideIndex, events: BattleEvent[]): void {
  const s = host.active(side);
  if (s.terastallized) return;
  const type = s.battler.teraType ?? s.battler.types[0];
  if (!type) return;
  s.terastallized = type;
  events.push({
    kind: 'tera',
    side,
    type,
    text: `${s.battler.name} Terastallized into the ${type.charAt(0).toUpperCase()}${type.slice(1)} type!`,
  });
}
