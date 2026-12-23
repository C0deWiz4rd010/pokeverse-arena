/**
 * One step on the grid, from collision to who notices it: warps, ledges, ground items, per-step
 * field effects, encounter rolls and trainer sight. Pure; randomness is handed in.
 */
import type { SeededRng } from '../../core/utils/rng';
import { asName } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { fishBiteBonus } from './boons';
import { comboShinyMultiplier } from './combo';
import { rollEncounter, type Moment } from './encounters';
import { FIELD_STEP_INTERVAL, applyFieldPoison } from './field';
import { getMap } from './maps';
import { DELTA, ahead, isTallGrass, ledgeLanding, tileAt, warpAt } from './movement';
import { canEnterRuntime, npcAtRuntime, type NpcPositions } from './npc-walk';
import { TILE } from './tiles';
import type { BattleSetup, Direction, EncounterZone, ItemId, MapDef, RpgSave, TrainerDef } from './rpg-types';


/** Shiny odds per wild roll (grass and fishing alike) — demo-friendly. */
export const SHINY_ODDS = 1 / 128;

/** Where a step in `dir` would end up (hopping a ledge lands two tiles on), or null if blocked. */
function destination(
  map: MapDef,
  npcs: NpcPositions,
  x: number,
  y: number,
  dir: Direction,
): { x: number; y: number; hopped: boolean } | null {
  const t = ahead(x, y, dir);
  // One-way ledges: pressing down hops over the edge, landing below it.
  const hop = ledgeLanding(map, t.x, t.y, dir);
  if (hop && canEnterRuntime(map, npcs, hop.x, hop.y)) return { ...hop, hopped: true };
  return canEnterRuntime(map, npcs, t.x, t.y) ? { ...t, hopped: false } : null;
}

export function canStep(map: MapDef, npcs: NpcPositions, x: number, y: number, dir: Direction): boolean {
  return destination(map, npcs, x, y, dir) !== null;
}

export type StepOutcome =
  | { readonly kind: 'blocked' }
  /** A ranger turns the player back. */
  | { readonly kind: 'gate'; readonly badge?: string; readonly text?: string }
  /** Stairs down in the Crystal Depths; the player stays put until the next floor exists. */
  | { readonly kind: 'deeper' }
  | { readonly kind: 'warp'; readonly save: RpgSave; readonly hopped: boolean }
  | { readonly kind: 'pickup'; readonly save: RpgSave; readonly item: ItemId; readonly qty: number; readonly grass: boolean; readonly hopped: boolean }
  | { readonly kind: 'walk'; readonly save: RpgSave; readonly grass: boolean; readonly hopped: boolean };

export function resolveStep(save: RpgSave, map: MapDef, npcs: NpcPositions, dir: Direction): StepOutcome {
  const t = destination(map, npcs, save.x, save.y, dir);
  if (!t) return { kind: 'blocked' };
  const { hopped } = t;
  const next: RpgSave = { ...save, x: t.x, y: t.y, facing: dir };
  const warp = warpAt(map, t.x, t.y);
  if (warp?.requiresBadge && !save.badges.includes(warp.requiresBadge)) return { kind: 'gate', badge: warp.requiresBadge };
  if (warp?.requiresFlag && !save.flags[warp.requiresFlag]) return { kind: 'gate', text: warp.blocked };
  if (warp?.to === '@deeper') return { kind: 'deeper' };
  if (warp) {
    if (warp.to === '@return') {
      const r = save.doorReturn ?? { map: save.respawn.map, x: save.respawn.x, y: save.respawn.y, facing: 'down' as Direction };
      return { kind: 'warp', hopped, save: { ...next, map: r.map, x: r.x, y: r.y, facing: r.facing } };
    }
    const target = getMap(warp.to);
    // Entering an interior: remember the outdoor tile just below the door.
    const doorReturn = target && !target.outdoor ? { map: save.map, x: t.x, y: t.y + 1, facing: 'down' as Direction } : save.doorReturn;
    return { kind: 'warp', hopped, save: { ...next, map: warp.to, x: warp.toX, y: warp.toY, facing: warp.toFacing ?? dir, doorReturn } };
  }
  const grass = isTallGrass(map, t.x, t.y);
  // A ground item is picked up once (the flag makes it stick).
  const gi = map.items.find((it) => it.x === t.x && it.y === t.y && !next.flags[it.flag]);
  if (gi) {
    return {
      kind: 'pickup',
      item: gi.item,
      qty: gi.qty,
      grass,
      hopped,
      save: {
        ...next,
        bag: { ...next.bag, [gi.item]: (next.bag[gi.item] ?? 0) + gi.qty },
        flags: { ...next.flags, [gi.flag]: true },
      },
    };
  }
  return { kind: 'walk', save: next, grass, hopped };
}

export interface WalkEffects {
  readonly save: RpgSave;
  /** Steps counted towards the next field-status tick. */
  readonly fieldSteps: number;
  /** A Repel covered this step (no wild roll). */
  readonly repelled: boolean;
  readonly repelWoreOff: boolean;
  /** Name of a partner the poison tick hurt. */
  readonly poisoned: string | null;
}

/** What walking itself costs: a Repel charge and, every few steps, poison damage. */
export function walkEffects(save: RpgSave, fieldSteps: number): WalkEffects {
  let next = save;
  const repelled = (next.repelSteps ?? 0) > 0;
  if (repelled) next = { ...next, repelSteps: (next.repelSteps ?? 0) - 1 };
  const repelWoreOff = repelled && next.repelSteps === 0;

  let steps = fieldSteps + 1;
  let poisoned: string | null = null;
  if (steps >= FIELD_STEP_INTERVAL) {
    steps = 0;
    const fp = applyFieldPoison(next.party);
    if (fp.hurt.length) {
      next = { ...next, party: fp.party };
      const hurt = next.party.find((p) => (p.nickname ?? p.species) === fp.hurt[0]);
      poisoned = hurt?.nickname ? asName(hurt.nickname) : titleCase(fp.hurt[0]!);
    }
  }
  return { save: next, fieldSteps: steps, repelled, repelWoreOff, poisoned };
}

/** Whether a wild can turn up on the tile the player now stands on: tall grass, or anywhere in a cave. */
export function encounterZone(map: MapDef, save: RpgSave, grass: boolean): EncounterZone | null {
  if (!map.encounter || !save.party.length) return null;
  return grass || map.encounter.everywhere ? map.encounter : null;
}

/** The water here with the Tide Badge's better bite rate. */
export function fishingZone(zone: EncounterZone, badges: readonly string[]): EncounterZone {
  return { ...zone, rate: Math.min(0.95, zone.rate + fishBiteBonus(badges)) };
}

/** Roll `zone` for a wild battle, shiny included (better odds for the chained species). */
export function rollWild(
  zone: EncounterZone,
  combo: RpgSave['combo'],
  rng: SeededRng,
  when?: Moment,
  outbreak?: { readonly species: string; readonly catchRate: number },
): BattleSetup | null {
  const roll = rollEncounter(zone, rng, when);
  if (!roll) return null;
  // The extra draw happens only during an outbreak, so other rolls stay as they were.
  const { species, catchRate } = outbreak && rng.chance(0.6) ? outbreak : roll;
  let boost = combo && combo.species === species ? comboShinyMultiplier(combo.count) : 1;
  if (species === outbreak?.species) boost = Math.min(12, boost * 3);
  return {
    kind: 'wild',
    foeSpecies: species,
    foeLevel: roll.level,
    foeCatchRate: catchRate,
    shiny: rng.chance(SHINY_ODDS * boost),
  };
}

/** The unbeaten line-of-sight trainer who can see the player, if any. */
export function trainerInSight(
  save: RpgSave,
  map: MapDef,
  npcs: NpcPositions,
): { trainer: TrainerDef; portrait: string; npcId: string } | null {
  for (const npc of map.npcs) {
    const trainer = npc.trainer;
    if (npc.kind !== 'trainer' || !trainer || !trainer.sight || save.flags[trainer.flag]) continue;
    const at = npcs[npc.id] ?? npc;
    const d = DELTA[at.facing];
    for (let step = 1; step <= trainer.sight; step++) {
      const tx = at.x + d.dx * step;
      const ty = at.y + d.dy * step;
      const tile = tileAt(map, tx, ty);
      if (!tile || !TILE[tile].walkable || npcAtRuntime(map, npcs, tx, ty)) break;
      if (save.x === tx && save.y === ty) return { trainer, portrait: npc.sprite, npcId: npc.id };
    }
  }
  return null;
}
