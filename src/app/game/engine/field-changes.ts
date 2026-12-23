/** Weather, terrain, hazards and side conditions that moves and abilities set. */
import { FAILED_TEXT, sideLabel } from './core-shared';
import {
  SCREEN_TURNS,
  TAILWIND_TURNS,
  TRICK_ROOM_TURNS,
  screenAllowed,
  screenSetMessage,
  type ScreenKind,
} from './field-effects';
import { addHazard, hazardSetMessage, type HazardKind } from './hazards';
import { itemById } from './items';
import { terrainSetMessage, type Terrain } from './terrain';
import { weatherSetMessage, type Weather } from './weather';
import type { CoreHost } from './core-host';
import type { BattleEvent, BattleSide, SideIndex } from './battle-types';

/** Set a timed weather; false (nothing logged) when it is already active. */
export function setWeather(
  host: CoreHost,
  weather: Weather,
  setter: BattleSide,
  events: BattleEvent[],
): boolean {
  if (host.field.weather === weather) return false;
  const item = itemById(setter.battler.item);
  host.field.weather = weather;
  host.field.weatherTurns = item?.weatherRock === weather ? 8 : 5;
  events.push({ kind: 'weather', weather, text: weatherSetMessage(weather) });
  return true;
}

/** Set a timed terrain; false when it is already active. */
export function setTerrain(host: CoreHost, terrain: Terrain, events: BattleEvent[]): boolean {
  if (host.field.terrain === terrain) return false;
  host.field.terrain = terrain;
  host.field.terrainTurns = 5;
  events.push({ kind: 'terrain', terrain, text: terrainSetMessage(terrain) });
  return true;
}

/** Add a hazard layer on `targetSide`; false when it is already at its maximum. */
export function layHazard(
  host: CoreHost,
  targetSide: SideIndex,
  kind: HazardKind,
  events: BattleEvent[],
): boolean {
  const res = addHazard(host.field.hazards[targetSide], kind);
  host.field.hazards[targetSide] = res.state;
  if (!res.added) return false;
  events.push({
    kind: 'hazard',
    side: targetSide,
    hazard: kind,
    text: hazardSetMessage(kind, sideLabel(targetSide)),
  });
  return true;
}

export function raiseScreen(
  host: CoreHost,
  side: SideIndex,
  kind: ScreenKind,
  events: BattleEvent[],
): boolean {
  const screens = host.field.screens[side];
  if (!screenAllowed(kind, host.field.weather) || screens[kind] > 0) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  screens[kind] = SCREEN_TURNS;
  events.push({ kind: 'field', text: screenSetMessage(kind, sideLabel(side)) });
  return true;
}

export function raiseTailwind(host: CoreHost, side: SideIndex, events: BattleEvent[]): boolean {
  if (host.field.tailwind[side] > 0) {
    events.push({ kind: 'status', text: FAILED_TEXT });
    return false;
  }
  host.field.tailwind[side] = TAILWIND_TURNS;
  events.push({ kind: 'field', text: `A tailwind blew in behind ${sideLabel(side)}!` });
  return true;
}

export function toggleTrickRoom(host: CoreHost, events: BattleEvent[]): void {
  if (host.field.trickRoom > 0) {
    host.field.trickRoom = 0;
    events.push({ kind: 'field', text: 'The twisted dimensions returned to normal!' });
  } else {
    host.field.trickRoom = TRICK_ROOM_TURNS;
    events.push({ kind: 'field', text: 'The dimensions were twisted — slowest moves first!' });
  }
}
