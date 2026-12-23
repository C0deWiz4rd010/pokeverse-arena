/** End of turn: residuals in speed order, then countdowns of volatiles, sides and the field. */
import { abilityById } from './abilities';
import { PERMANENT_TURNS, other, sideLabel } from './core-shared';
import { battlerGrounded, sideTypes } from './damage';
import { screenEndMessage, type ScreenKind } from './field-effects';
import { heal } from './health';
import { checkReactiveItem } from './held-items';
import { indirectDamage } from './indirect-damage';
import { itemById } from './items';
import { changeStage } from './stat-changes';
import { residualDamage, residualMessage } from './status';
import { inflictStatus } from './status-changes';
import { terrainHeal, terrainSetMessage } from './terrain';
import { bySpeed } from './turn-order';
import {
  takesWeatherChip,
  weatherChipDamage,
  weatherChipMessage,
  weatherSetMessage,
} from './weather';
import type { CoreHost } from './core-host';
import type { BattleEvent, SideIndex } from './battle-types';

/** One side's residuals; stops early when the host says the faint ends them. */
function sideResiduals(host: CoreHost, side: SideIndex, events: BattleEvent[]): void {
  const field = host.field;
  const s = host.active(side);
  const ability = abilityById(s.battler.ability);
  const item = itemById(s.battler.item);
  const magicGuard = ability?.magicGuard === true;

  // Weather chip
  if (!magicGuard && takesWeatherChip(field.weather, sideTypes(s))) {
    const dmg = weatherChipDamage(field.weather, s.maxHp, sideTypes(s));
    indirectDamage(host, side, dmg, events, weatherChipMessage(s.battler.name, field.weather));
    if (host.afterResidual(side, events)) return;
  }

  // Grassy Terrain heal
  const terrain = terrainHeal(field.terrain, s.maxHp, battlerGrounded(s));
  if (terrain > 0 && s.currentHp < s.maxHp) {
    heal(host, side, terrain, events, `${s.battler.name} is healed by the terrain!`);
  }

  // Speed Boost (not on the turn the Pokémon came in)
  if (ability?.speedBoost && !s.switchedThisTurn) {
    changeStage(host, side, 'speed', 1, events);
  }

  // Leftovers / Black Sludge (which hurts non-Poison holders even at full HP)
  if (item?.poisonOnly && !sideTypes(s).includes('poison')) {
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(s.maxHp / 8)),
      events,
      `${s.battler.name} is hurt by the Black Sludge!`,
    );
    if (host.afterResidual(side, events)) return;
  } else if (item?.leftovers && s.currentHp < s.maxHp) {
    heal(
      host,
      side,
      Math.max(1, Math.floor(s.maxHp * item.leftovers)),
      events,
      `${s.battler.name} restored a little HP!`,
    );
  }

  // Status residual
  if (!magicGuard && (s.status === 'burn' || s.status === 'poison' || s.status === 'toxic')) {
    if (s.status === 'toxic') s.toxicCounter += 1;
    const dmg = residualDamage(s.status, s.maxHp, s.toxicCounter);
    indirectDamage(host, side, dmg, events, residualMessage(s.battler.name, s.status));
    if (host.afterResidual(side, events)) return;
  }

  // Leech Seed drain
  if (s.volatiles.leechSeed && !magicGuard) {
    const before = s.currentHp;
    indirectDamage(
      host,
      side,
      Math.max(1, Math.floor(s.maxHp / 8)),
      events,
      `${s.battler.name}'s health is sapped by Leech Seed!`,
    );
    // The seeder only gains what the target actually lost.
    const drained = before - s.currentHp;
    if (host.active(other(side)).currentHp > 0) heal(host, other(side), drained, events, '');
    if (host.afterResidual(side, events)) return;
  }

  // Orbs (self-inflict at end of first eligible turn; type immunities and terrain still apply)
  if (item?.selfStatus && s.status === 'none') {
    inflictStatus(host, side, item.selfStatus, events);
  }
  // Lum / Sitrus fallback (they normally trigger right when the status or damage lands)
  checkReactiveItem(host, side, events);
}

/** Volatile countdowns (Taunt, Encore) for whoever is still standing. */
function tickVolatiles(host: CoreHost, events: BattleEvent[]): void {
  for (const side of [0, 1] as const) {
    const v = host.active(side).volatiles;
    if (v.taunt > 0) {
      v.taunt -= 1;
      if (v.taunt === 0) {
        events.push({
          kind: 'status',
          text: `${host.active(side).battler.name} shook off the taunt!`,
        });
      }
    }
    if (v.encore && --v.encore.turns <= 0) {
      v.encore = null;
      events.push({ kind: 'status', text: `${host.active(side).battler.name}'s encore ended!` });
    }
  }
}

/** Side conditions: screens and Tailwind wear off, Trick Room ends. */
function tickSideConditions(host: CoreHost, events: BattleEvent[]): void {
  const field = host.field;
  for (const side of [0, 1] as const) {
    const screens = field.screens[side];
    for (const kind of Object.keys(screens) as ScreenKind[]) {
      if (screens[kind] > 0 && --screens[kind] === 0) {
        events.push({ kind: 'field', text: screenEndMessage(kind, sideLabel(side)) });
      }
    }
    if (field.tailwind[side] > 0 && --field.tailwind[side] === 0) {
      events.push({
        kind: 'field',
        text: `The tailwind behind ${sideLabel(side)} petered out.`,
      });
    }
  }
  if (field.trickRoom > 0 && --field.trickRoom === 0) {
    events.push({ kind: 'field', text: 'The twisted dimensions returned to normal!' });
  }
}

/** A gym's permanent weather / terrain returns once a timed one runs out. */
function tickField(host: CoreHost, events: BattleEvent[]): void {
  const field = host.field;
  if (field.weatherTurns > 0) {
    field.weatherTurns -= 1;
    if (field.weatherTurns === 0 && field.weather !== 'none') {
      const base = field.baseWeather ?? 'none';
      if (base !== 'none' && base !== field.weather) {
        field.weather = base;
        field.weatherTurns = PERMANENT_TURNS;
        events.push({ kind: 'weather', weather: base, text: weatherSetMessage(base) });
      } else if (base !== 'none') {
        field.weatherTurns = PERMANENT_TURNS;
      } else {
        field.weather = 'none';
        events.push({ kind: 'weather', weather: 'none', text: 'The weather cleared up.' });
      }
    }
  }
  if (field.terrainTurns > 0) {
    field.terrainTurns -= 1;
    if (field.terrainTurns === 0 && field.terrain !== 'none') {
      const base = field.baseTerrain ?? 'none';
      if (base !== 'none' && base !== field.terrain) {
        field.terrain = base;
        field.terrainTurns = PERMANENT_TURNS;
        events.push({ kind: 'terrain', terrain: base, text: terrainSetMessage(base) });
      } else if (base !== 'none') {
        field.terrainTurns = PERMANENT_TURNS;
      } else {
        field.terrain = 'none';
        events.push({ kind: 'terrain', terrain: 'none', text: 'The terrain faded.' });
      }
    }
  }
}

export function endOfTurn(host: CoreHost, events: BattleEvent[]): void {
  for (const side of bySpeed(host)) {
    if (host.active(side).currentHp <= 0 || host.finished()) continue;
    sideResiduals(host, side, events);
  }
  tickVolatiles(host, events);
  tickSideConditions(host, events);
  tickField(host, events);
}
