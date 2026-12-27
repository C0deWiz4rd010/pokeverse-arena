/**
 * How much a hit takes, by the formula of the battle engine. It works with fractions but only adds,
 * multiplies and rounds, which every browser does alike, and its results are whole.
 *
 * It also makes a new object for every result. So each pairing of attack and target is worked out
 * once for all 32 outcomes (16 rolls, with and without a critical hit) and then looked up.
 */
import { effectiveness, type PokemonType } from '../../core/utils/type-chart';
import {
  DAMAGE_ROLLS,
  STAB_MULTIPLIER,
  computeDamage,
  type DamageInput,
} from '../engine/damage-formula';
import type { StatusCondition } from '../engine/status';
import { canApplyStatus } from '../engine/status-immunity';
import { isYours } from './boon-moves';
import { isBoss, typeOfCode } from './codes';
import { BOSSES } from './data/kits';
import { speciesBase } from './data/rift-data';
import { idiv } from './fixed';
import { riftStats } from './kit';
import type { World } from './layout';
import type { HeroSpec, Kit, MoveShape } from './types';

const LEVEL = 50;
/** One hit in so many is critical, unless boons and items say otherwise. */
export const CRIT_ONE_IN = 24;

/** Damage of one hit of each shape in thousandths of the move, and how often one cast can hit. */
export const SHAPE_SHARE: Readonly<Record<MoveShape, number>> = {
  shot: 1000,
  fan: 400,
  cone: 1150,
  lane: 1000,
  blast: 1000,
  ring: 1150,
  dash: 1150,
  patch: 250,
};
export const SHAPE_HITS: Readonly<Record<MoveShape, number>> = {
  shot: 1,
  fan: 3,
  cone: 1,
  lane: 1,
  blast: 1,
  ring: 1,
  dash: 1,
  patch: 5,
};

/* ------------------------------------------------------------- type effect */

/**
 * The least and the most, by who is hit. `boss` holds in both directions: without it a boss would
 * take eight times as long with one kit as with another, and one kit would hardly feel its hits.
 */
const EFFECT_LIMITS = {
  foe: [0.25, 2],
  boss: [0.8, 1.5],
  hero: [0.5, 1.5],
} as const;

/** How well a type hits somebody. Nobody is immune: an attack that does nothing is no fun here. */
export function typeEffect(
  type: PokemonType,
  types: readonly PokemonType[],
  target: keyof typeof EFFECT_LIMITS,
): number {
  const [least, most] = EFFECT_LIMITS[target];
  return Math.min(most, Math.max(least, effectiveness(type, types)));
}

/* --------------------------------------------------------------- the foes */

/** What the simulation wants to know about a species. */
export interface FoeSheet {
  readonly types: readonly PokemonType[];
  readonly stats: Kit['stats'];
  /** Foes attack with their better side. */
  readonly special: boolean;
  readonly boss: boolean;
  /** Status problems this species cannot get. */
  readonly noBurn: boolean;
  readonly noPoison: boolean;
  readonly noParalysis: boolean;
  readonly noFreeze: boolean;
}

/** A species without data is average in everything and has no type: everything hits it alike. */
const AVERAGE: Kit['stats'] = {
  hp: 155,
  attack: 100,
  defense: 100,
  'special-attack': 100,
  'special-defense': 100,
  speed: 100,
};

/** Outside of the function, because one that holds a closure takes memory on every call. */
const BOSS_SPECIES: ReadonlySet<number> = new Set(BOSSES.map(({ species }) => species));

/** The data never changes, so all worlds share what was looked up. */
const sheets = new Map<number, FoeSheet>();

export function foeSheet(species: number): FoeSheet {
  let sheet = sheets.get(species);
  if (!sheet) {
    const data = speciesBase(species);
    const types = data?.types ?? [];
    const stats = data ? riftStats(data.base) : AVERAGE;
    sheet = {
      types,
      stats,
      special: stats['special-attack'] > stats.attack,
      boss: BOSS_SPECIES.has(species),
      noBurn: !canApplyStatus('burn', types, 'none'),
      noPoison: !canApplyStatus('poison', types, 'none'),
      noParalysis: !canApplyStatus('paralysis', types, 'none'),
      noFreeze: !canApplyStatus('freeze', types, 'none'),
    };
    sheets.set(species, sheet);
  }
  return sheet;
}

/* ------------------------------------------------------------ the outcomes */

const ROLLS = DAMAGE_ROLLS.length;

/** All outcomes of one pairing: the 16 rolls, then the same with a critical hit. */
type Outcomes = Int32Array;

interface Book {
  readonly toFoes: Map<number, Outcomes>;
  readonly toHero: Map<number, Outcomes>;
  /** What your types cannot get. Looked up, because the engine makes objects to find out. */
  readonly immune: ReadonlySet<StatusCondition>;
}

const AILMENTS = ['burn', 'poison', 'toxic', 'paralysis', 'freeze', 'sleep'] as const;

/** One per Pokémon that plays; gone together with it. */
const books = new WeakMap<HeroSpec, Book>();

function bookOf(hero: HeroSpec): Book {
  return books.get(hero) ?? newBook(hero);
}

/** Apart from `bookOf`, because a function that holds a closure takes memory on every call. */
function newBook(hero: HeroSpec): Book {
  const immune = AILMENTS.filter((status) => !canApplyStatus(status, hero.types, 'none'));
  const book: Book = { toFoes: new Map(), toHero: new Map(), immune: new Set(immune) };
  books.set(hero, book);
  return book;
}

/** Whether your own types protect you from a status. */
export function isImmune(hero: HeroSpec, status: StatusCondition): boolean {
  return bookOf(hero).immune.has(status);
}

function allOutcomes(input: Omit<DamageInput, 'level' | 'crit' | 'roll'>): Outcomes {
  const out = new Int32Array(2 * ROLLS);
  for (let n = 0; n < out.length; n++) {
    const roll = DAMAGE_ROLLS[n % ROLLS]!;
    out[n] = computeDamage({ ...input, level: LEVEL, crit: n >= ROLLS, roll }).damage;
  }
  return out;
}

function pick(w: World, outcomes: Outcomes, crit: boolean): number {
  return outcomes[w.rng.int(0, ROLLS - 1) + (crit ? ROLLS : 0)]!;
}

/** Places in the key for the attacks, yours and those of the boons. */
const SOURCES = 32;

/**
 * Rolls the damage of your attack `source` against foe `i`, before everything that is not in the
 * games. Attacks of boons get nothing for being of your own type, or they would suit some better.
 * Of a boss both defences count as their mean, so that no kit is stuck at the wrong one.
 */
export function damageToFoe(w: World, i: number, source: number, crit: boolean): number {
  const { hero, foe } = w;
  const species = foe.species[i]!;
  const boss = isBoss(foe.kind[i]!);
  const { toFoes } = bookOf(hero);
  const key = (species * SOURCES + source) * 2 + (boss ? 1 : 0);
  let outcomes = toFoes.get(key);
  if (!outcomes) {
    const { types, stats } = foeSheet(species);
    const move = w.attacks[source]!;
    const { defense, 'special-defense': spDef } = stats;
    outcomes = allOutcomes({
      power: move.power,
      attack: hero.stats[move.special ? 'special-attack' : 'attack'],
      defense: boss ? idiv(defense + spDef, 2) : move.special ? spDef : defense,
      stab: isYours(source) && hero.types.includes(move.type) ? STAB_MULTIPLIER : 1,
      typeEffectiveness: typeEffect(move.type, types, boss ? 'boss' : 'foe'),
    });
    toFoes.set(key, outcomes);
  }
  return pick(w, outcomes, crit);
}

/** What foes deal compared with the formula, per zone. */
const ZONE_MODIFIER = [0.6, 0.72, 1.75] as const;

/** Rolls the damage a species deals to you, before your protection. `power` is below 1024. */
export function damageToHero(
  w: World,
  species: number,
  type: number,
  power: number,
  crit: boolean,
): number {
  const { hero, room } = w;
  const { toHero } = bookOf(hero);
  const key = ((species * 32 + type) * 1024 + power) * 4 + room.zone;
  let outcomes = toHero.get(key);
  if (!outcomes) {
    const { stats, special, boss } = foeSheet(species);
    outcomes = allOutcomes({
      power,
      attack: stats[special ? 'special-attack' : 'attack'],
      defense: hero.stats[special ? 'special-defense' : 'defense'],
      stab: 1,
      typeEffectiveness: typeEffect(typeOfCode(type), hero.types, boss ? 'boss' : 'hero'),
      modifier: ZONE_MODIFIER[room.zone],
    });
    toHero.set(key, outcomes);
  }
  return pick(w, outcomes, crit);
}

/** Whether luck makes a hit critical; `pct` is 100 without boons and items. */
export function rollCrit(w: World, pct: number): boolean {
  return w.rng.int(0, CRIT_ONE_IN * 100 - 1) < pct;
}

/** `value` thousandths of `damage`, to the nearest whole number, but at least 1. */
export function shareOf(damage: number, thousandths: number): number {
  return Math.max(1, idiv(damage * thousandths + 500, 1000));
}
