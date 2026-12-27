/**
 * The six kinds of foe as data (`docs/rift-contract.md`, section 5) and how one of them, or a boss,
 * enters the room. Everything that makes a fight easier or harder is a number in here or in
 * `waves.ts`, for the bosses in `data/kits.ts` and `boss-patterns.ts`.
 */
import { ELITE, typeCode } from './codes';
import { foeSheet } from './damage';
import { BOSSES, FOES, type BossDef } from './data/kits';
import { TILE, idiv } from './fixed';
import { KIND, addFoe, type World } from './layout';
import { foeHpAt } from './risk';
import type { ArchetypeId, RoomSpec } from './types';

type Zone = RoomSpec['zone'];

export interface Archetype {
  /** The first zone in which it appears. */
  readonly zone: Zone;
  /** What it costs in the budget of a wave. */
  readonly points: number;
  readonly hp: number;
  /** Units per tick. */
  readonly speed: number;
  readonly power: number;
  /** Ticks of warning, and ticks from the attack until the next may begin. */
  readonly warning: number;
  readonly pause: number;
  /** It likes to be so far away from you, from middle to middle: it comes closer or steps back. */
  readonly near: number;
  readonly far: number;
}

export const ARCHETYPES: Readonly<Record<ArchetypeId, Archetype>> = {
  swarmer: {
    zone: 0,
    points: 1,
    hp: 60,
    speed: 60,
    power: 40,
    warning: 36,
    pause: 90,
    near: 0,
    far: 717,
  },
  runner: {
    zone: 0,
    points: 2,
    hp: 140,
    speed: 56,
    power: 65,
    warning: 42,
    pause: 150,
    near: 1.5 * TILE,
    far: 3 * TILE,
  },
  shooter: {
    zone: 0,
    points: 2,
    hp: 110,
    speed: 40,
    power: 30,
    warning: 36,
    pause: 165,
    near: 3 * TILE,
    far: 4 * TILE,
  },
  thrower: {
    zone: 1,
    points: 3,
    hp: 150,
    speed: 36,
    power: 70,
    warning: 54,
    pause: 150,
    near: 3 * TILE,
    far: 4 * TILE,
  },
  guard: {
    zone: 1,
    points: 4,
    hp: 320,
    speed: 32,
    power: 90,
    warning: 48,
    pause: 120,
    near: 0,
    far: 1.25 * TILE,
  },
  caller: {
    zone: 2,
    points: 5,
    hp: 220,
    speed: 36,
    power: 0,
    warning: 72,
    pause: 300,
    near: 3.25 * TILE,
    far: 4 * TILE,
  },
};

/** The same by the foe column `kind`; the bosses are in {@link BOSS_OF}. */
export const ARCHETYPE_OF: readonly (Archetype | undefined)[] = Array.from(
  { length: Object.keys(KIND).length + 1 },
  (_, kind) => Object.entries(ARCHETYPES).find(([id]) => KIND[id as ArchetypeId] === kind)?.[1],
);

const BOSS_OF: readonly (BossDef | undefined)[] = ARCHETYPE_OF.map((_, kind) =>
  BOSSES.find((boss) => KIND[boss.slug] === kind),
);
/** A boss comes so close to you. */
const BOSS_FAR = 1.25 * TILE;

/**
 * What is needed for every foe in every tick, by kind. Numbers that were worked out with fractions
 * keep taking memory when they are read from an object, from here they do not.
 */
export const SPEED = Int32Array.from(
  ARCHETYPE_OF,
  (type, kind) => (type ?? BOSS_OF[kind])?.speed ?? 0,
);
export const NEAR = Int32Array.from(ARCHETYPE_OF, (type) => type?.near ?? 0);
export const FAR = Int32Array.from(ARCHETYPE_OF, (type) => type?.far ?? BOSS_FAR);

/** Percent of the HP in the table, by zone. */
const ZONE_HP = [100, 140, 180] as const;
/** An elite has so many times the HP, and a shield is this percentage of them on top. */
const ELITE_HP = 4;
const ELITE_SHIELD_PCT = 30;
/** Percent of the usual warning; `startFoeArea` never lets it get shorter than 30 ticks. */
export const SWIFT_PCT = 70;

/** Whoever has just come looks around for so long, everybody a little differently. */
const LOOK_AROUND = 30;
const LOOK_SPREAD = 32;

/** HP of a usual foe of this kind in a zone, without risk. */
export function foeHp(kind: ArchetypeId, zone: Zone): number {
  return idiv(ARCHETYPES[kind].hp * ZONE_HP[zone], 100);
}

/**
 * Puts a foe of the game into the room, with everything the table says; -1 if the pool is full.
 * `elite` is one of {@link ELITE} or 0. `points`: what the wave counts for it, 0 for whoever was
 * called or split off.
 */
export function enterFoe(
  w: World,
  kind: number,
  species: number,
  x: number,
  y: number,
  elite: number,
  points: number,
): number {
  const boss = BOSS_OF[kind];
  // Its HP are those of the one zone it lives in, and `bosses.ts` says when it begins.
  if (boss) return addFoe(w, kind, species, x, y, foeHpAt(boss.hp, w.room.risk));
  const usual = idiv(ARCHETYPE_OF[kind]!.hp * ZONE_HP[w.room.zone], 100) * (elite ? ELITE_HP : 1);
  const hp = foeHpAt(usual, w.room.risk);
  const i = addFoe(w, kind, species, x, y, hp);
  if (i < 0) return -1;
  const { foe } = w;
  foe.points[i] = points;
  foe.elite[i] = elite;
  if (elite === ELITE.shield) foe.shield[i] = idiv(hp * ELITE_SHIELD_PCT, 100);
  foe.cd[i] = LOOK_AROUND + ((foe.id[i]! * 13) & (LOOK_SPREAD - 1));
  return i;
}

/** Looked up once, because foes are called in the middle of a fight. */
const SPECIES = ([0, 1, 2] as const).map((zone) => {
  const byKind = new Map<ArchetypeId, number[]>();
  for (const foe of FOES) {
    if (foe.zone === zone) byKind.set(foe.kind, [...(byKind.get(foe.kind) ?? []), foe.species]);
  }
  return byKind;
});
const NOBODY: readonly number[] = [];

/** The species that play this kind of foe in a zone; none before the first zone of the kind. */
export function speciesOf(zone: Zone, kind: ArchetypeId): readonly number[] {
  return SPECIES[zone]!.get(kind) ?? NOBODY;
}

/** Everybody who can appear in a zone, called ones too, for the picture to load. */
export function speciesIn(zone: Zone): number[] {
  return FOES.filter((foe) => foe.zone === zone).map((foe) => foe.species);
}

const ATTACK_TYPES = new Map(FOES.map((foe) => [foe.species, foe.attack]));

/** What foes attack with: usually their first type. A species without data counts as Normal. */
export function attackType(species: number): number {
  return typeCode(ATTACK_TYPES.get(species) ?? foeSheet(species).types[0] ?? 'normal');
}
