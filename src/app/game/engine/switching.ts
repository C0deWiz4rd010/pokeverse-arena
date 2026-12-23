/** Entry abilities, including the foe-directed ones that wait for a living foe. */
import { abilityById, type Ability } from './abilities';
import { other } from './core-shared';
import { setTerrain, setWeather } from './field-changes';
import { changeStage } from './stat-changes';
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

function foeEntryEffects(
  host: CoreHost,
  side: SideIndex,
  ability: Ability,
  events: BattleEvent[],
): void {
  const s = host.active(side);
  if (ability.intimidate) {
    changeStage(host, other(side), 'attack', -ability.intimidate, events, true);
    events.push({
      kind: 'ability',
      side,
      ability: ability.id,
      text: `${s.battler.name}'s Intimidate cut the foe's Attack!`,
    });
  }
  if (ability.download) {
    const foe = host.active(other(side));
    const stat =
      foe.battler.stats.defense < foe.battler.stats['special-defense']
        ? 'attack'
        : 'special-attack';
    changeStage(host, side, stat, 1, events);
    events.push({
      kind: 'ability',
      side,
      ability: ability.id,
      text: `${s.battler.name}'s Download analysed the foe!`,
    });
  }
}

/**
 * Weather / terrain setters, Intimidate and Download for the Pokémon that just entered. When
 * the foe's slot is fainted (a double KO), the foe-directed part is noted in `deferred` and
 * waits until the foe's replacement is in, so it is not wasted on the fainted Pokémon.
 */
export function fireEntryAbility(
  host: CoreHost,
  deferred: Set<SideIndex>,
  side: SideIndex,
  events: BattleEvent[],
): void {
  const s = host.active(side);
  const ability = abilityById(s.battler.ability);
  if (!ability) return;
  if (ability.weatherOnEntry) setWeather(host, ability.weatherOnEntry, s, events);
  if (ability.terrainOnEntry) setTerrain(host, ability.terrainOnEntry, events);
  if (!ability.intimidate && !ability.download) return;
  if (host.active(other(side)).currentHp <= 0) {
    deferred.add(side);
    return;
  }
  foeEntryEffects(host, side, ability, events);
}

/**
 * A new Pokémon entered on `side`: its own pending entry effect is dropped (its predecessor
 * left) and the other side's deferred Intimidate / Download lands on the newcomer.
 */
export function enteredField(
  host: CoreHost,
  deferred: Set<SideIndex>,
  side: SideIndex,
  events: BattleEvent[],
): void {
  deferred.delete(side);
  const source = other(side);
  // A newcomer that fell to the entry hazards leaves the effect for the next one.
  if (host.active(side).currentHp <= 0 || !deferred.delete(source)) return;
  const s = host.active(source);
  const ability = abilityById(s.battler.ability);
  if (ability && s.currentHp > 0) foeEntryEffects(host, source, ability, events);
}
