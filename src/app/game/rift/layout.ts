/**
 * Where every number of the simulation lives. All state is one `Int32Array`, so that a copy is one
 * `slice`, a hash is one loop and a tick allocates nothing. A changed layout changes every recorded
 * hash: use a spare column first.
 *
 * Apart from `world.ts`, because the parts of a tick need the layout and `world.ts` needs the parts.
 * Import it from `world.ts` outside this folder.
 */
import type { SeededRng } from '../../core/utils/rng';
import { attacksOf } from './boon-moves';
import { giftsOf } from './gifts';
import type { ArchetypeId, BossId, HeroSpec, RiftMove, RoomSpec } from './types';

export const FOE_CAP = 96;
export const SHOT_CAP = 128;
export const AREA_CAP = 48;
/** Events for picture and sound: at most this many per tick, this many numbers each. */
export const EVENT_CAP = 64;
export const EVENT_SIZE = 5;

// prettier-ignore
export const HEAD = [
  'tick', 'outcome', 'prevInput', 'hp', 'maxHp', 'x', 'y', 'px', 'py', 'heading', 'moveH', 'dodgeT',
  'dodgeCd', 'dashT', 'invulnT', 'bufferBits', 'bufferT', 'castSlot', 'castT', 'cd0', 'cd1', 'cd2', 'cd3', 'perfectCd',
  'burnT', 'poisonT', 'toxic', 'slowT', 'slowPct', 'chill', 'chillT', 'shield', 'healFrac', 'hits', 'streak', 'streakT',
  'nextHit', 'castCount', 'lastSlot', 'sameCount', 'beltUsed', 'revived', 'wave', 'waveT', 'spawnI', 'alive', 'pointsLeft',
  'nextId', 'rngFight', 'taken', 'dealt', 'kills', 'aliveMax', 'wavePoints', 'boltT', 'dodgeGiftT',
] as const;

// prettier-ignore
export const FOE = [
  'kind', 'species', 'id', 'x', 'y', 'px', 'py', 'heading', 'hp', 'maxHp', 'state', 't', 'cd', 'elite',
  'shield', 'burnT', 'poisonT', 'toxic', 'slowT', 'slowPct', 'chill', 'chillT', 'freezeT', 'stunT', 'sleepT', 'confuseT',
  'immuneT', 'crackT', 'weakT', 'pushH', 'pushT', 'pattern', 'phase', 'step', 'points', 'side',
] as const;

// prettier-ignore
export const SHOT = [
  'kind', 'owner', 'slot', 'x', 'y', 'px', 'py', 'vx', 'vy', 'r', 'life', 'pierce', 'homing', 'power',
  'type', 'lastHit',
] as const;

// prettier-ignore
export const AREA = [
  'shape', 'owner', 'source', 'x', 'y', 'heading', 'a', 'b', 'windup', 'windupMax', 'active', 'every',
  'power', 'type', 'hit0', 'hit1', 'hit2',
] as const;

const FOE_AT = HEAD.length;
const SHOT_AT = FOE_AT + FOE.length * FOE_CAP;
const AREA_AT = SHOT_AT + SHOT.length * SHOT_CAP;
/** Numbers in a world. */
export const WORLD_SIZE = AREA_AT + AREA.length * AREA_CAP;

/** Position of every header value: `w.h[H.hp]`. */
export const H = Object.fromEntries(HEAD.map((name, i) => [name, i])) as Readonly<
  Record<(typeof HEAD)[number], number>
>;

/** Values of the foe column `kind`; 0 = free. */
export const KIND: Readonly<Record<ArchetypeId | BossId, number>> = {
  swarmer: 1,
  runner: 2,
  shooter: 3,
  thrower: 4,
  guard: 5,
  caller: 6,
  snorlax: 7,
  steelix: 8,
  giratina: 9,
};

/** One array per column, all of the same length. */
export type Cols<K extends readonly string[]> = Readonly<Record<K[number], Int32Array>>;

export interface World {
  /** The whole state; everything below is a view into it. */
  readonly m: Int32Array;
  /** Header, indexed by {@link H}. */
  readonly h: Int32Array;
  readonly foe: Cols<typeof FOE>;
  readonly shot: Cols<typeof SHOT>;
  readonly area: Cols<typeof AREA>;
  /** Input that never changes, so it is not hashed. */
  readonly room: RoomSpec;
  readonly hero: HeroSpec;
  /** What follows from `hero`: your four attacks, from 4 on those of the boons (`boon-moves.ts`). */
  readonly attacks: readonly RiftMove[];
  /** What your boons, sets and items are worth, 0 = you do not have it (`gifts.ts`). */
  readonly gift: Int32Array;
  /** Luck of the fight; its state is copied to `rngFight` each tick. */
  readonly rng: SeededRng;
  /** What happened in the last tick, for picture and sound; not hashed. */
  readonly ev: Int32Array;
  evN: number;
}

function columns<K extends readonly string[]>(
  m: Int32Array,
  names: K,
  at: number,
  cap: number,
): Cols<K> {
  return Object.fromEntries(
    names.map((name, i) => [name, m.subarray(at + i * cap, at + (i + 1) * cap)]),
  ) as Cols<K>;
}

/** The world whose state is `m`. */
export function worldOver(m: Int32Array, room: RoomSpec, hero: HeroSpec, rng: SeededRng): World {
  return {
    m,
    h: m.subarray(0, FOE_AT),
    foe: columns(m, FOE, FOE_AT, FOE_CAP),
    shot: columns(m, SHOT, SHOT_AT, SHOT_CAP),
    area: columns(m, AREA, AREA_AT, AREA_CAP),
    room,
    hero,
    attacks: attacksOf(hero),
    gift: giftsOf(hero.mods),
    rng,
    ev: new Int32Array(EVENT_CAP * EVENT_SIZE),
    evN: 0,
  };
}

/**
 * Puts a foe into the lowest free place and returns its index, or -1 if all are taken. The circle
 * must be clear of walls there. Every column starts at 0, whoever had the place before.
 */
export function addFoe(
  w: World,
  kind: number,
  species: number,
  x: number,
  y: number,
  hp: number,
): number {
  const { m, h, foe } = w;
  const i = foe.kind.indexOf(0);
  if (i < 0) return -1;
  for (let c = 0; c < FOE.length; c++) m[FOE_AT + c * FOE_CAP + i] = 0;
  foe.kind[i] = kind;
  foe.species[i] = species;
  foe.id[i] = h[H.nextId]!;
  foe.x[i] = foe.px[i] = x;
  foe.y[i] = foe.py[i] = y;
  foe.hp[i] = foe.maxHp[i] = hp;
  h[H.nextId] = h[H.nextId]! + 1;
  h[H.alive] = h[H.alive]! + 1;
  return i;
}
