/** Builds for tests and measurements of Rift Hunter, and a stage on which one of them is tried. */
import { hitFoe } from '../app/game/rift/effects';
import { TILE } from '../app/game/rift/fixed';
import { encodeInput } from '../app/game/rift/input';
import { NO_MODS, foldMods } from '../app/game/rift/mods';
import type { BoonId, HeroSpec, ItemId, Mods, RiftMove } from '../app/game/rift/types';
import {
  AREA_CAP,
  EVENT_SIZE,
  H,
  KIND,
  addFoe,
  createWorld,
  stepWorld,
  type World,
} from '../app/game/rift/world';
import { emptyRoom, fixtureHero } from './rift-replay';

/** Boons and items alone, without comfort, help and risk. */
export function modsOf(
  boons: readonly BoonId[],
  items: readonly ItemId[] = [],
  rank: 1 | 2 = 1,
): Mods {
  if (boons.length === 0 && items.length === 0) return NO_MODS;
  return foldMods({
    build: { boons: boons.map((id) => ({ id, rank })), items },
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    assist: { tempo: 100, warnPct: 100, damagePct: 100 },
    risk: 0,
  });
}

/** A foe of no type, without weaknesses and with average stats. */
export const NEUTRAL = 9999;
export const FOE_HP = 9600;

/** An attack without anything special about it: Bug has no effect of its own on a cone. */
const plain: RiftMove = {
  ...fixtureHero().moves[0]!,
  type: 'bug',
  power: 60,
  windup: 0,
  cooldown: 9999,
};

/**
 * A big empty room in which nobody attacks and you have four plain attacks. `moves` changes single
 * ones, by their place.
 */
export function stage(
  mods: Mods,
  moves: readonly Partial<RiftMove>[] = [],
  hero: Partial<HeroSpec> = {},
): World {
  const four = [0, 1, 2, 3].map((n) => ({ ...plain, ...moves[n] }));
  return createWorld(
    emptyRoom(21, 21),
    fixtureHero({ types: [], moves: four, mods, hp: 9999, ...hero }),
    'stage',
  );
}

/** Somebody who only stands there, so many tiles away from you. Returns the index. */
export function foeAt(w: World, dx: number, dy: number, hp = FOE_HP, species = NEUTRAL): number {
  return addFoe(w, KIND.thrower, species, w.h[H.x]! + dx * TILE, w.h[H.y]! + dy * TILE, hp);
}

/** Buttons without walking; attacks 1–4 as 1, 2, 4, 8. */
export const buttons = (attacks: number, dodge = false): number =>
  encodeInput({ angle: 0, moving: false, dodge, attacks });
/** Rolls to the right. */
export const ROLL = encodeInput({ angle: 0, moving: true, dodge: true, attacks: 0 });

/** Attack `slot` hits foe `i` with its whole damage, as the first hit of a cast. */
export function hit(w: World, i: number, slot: number): number {
  return hitFoe(w, i, slot, 1000, true);
}

export type RiftEvent = readonly [code: number, who: number, value: number];

export function eventsOf(w: World, code?: number): RiftEvent[] {
  const all = Array.from({ length: w.evN }, (_, n): RiftEvent => {
    const at = n * EVENT_SIZE;
    return [w.ev[at]!, w.ev[at + 1]!, w.ev[at + 2]!];
  });
  return code === undefined ? all : all.filter(([one]) => one === code);
}

/** Indexes of the areas of attack `source`. */
export function areasOf({ area }: World, source: number): number[] {
  return Array.from({ length: AREA_CAP }, (_, i) => i).filter(
    (i) => area.shape[i] !== 0 && area.owner[i] === 0 && area.source[i] === source,
  );
}

export function wait(w: World, ticks: number, input = 0): void {
  for (let t = 0; t < ticks; t++) stepWorld(w, input);
}
