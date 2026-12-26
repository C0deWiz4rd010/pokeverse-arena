/**
 * Two players for Rift Hunter that need no hands, to measure how hard the rooms are. They see what
 * a player sees: places of foes, warnings, shots, walls and their own Pokémon. They do not look at
 * timers of foes, at HP or at the luck to come.
 *
 * - The **simple** bot walks away from the nearest foe, never dodges and holds all attack buttons.
 *   It leaves a warning at the last moment ({@link lateOf}). Without that no kit without healing
 *   survives five rooms, for every attack hits whoever ignores it.
 * - The **good** bot also reads warnings and shots, twelve ticks after they appear, walks out of
 *   them and dodges what it cannot walk out of.
 *
 * In a boss room both look for their way out as `rift-escape.ts` says. Whole runs are played by the
 * players of `rift-player.ts`: these two with two rules for their buttons, and the walker.
 *
 * How often the simple bot wins says how hard two rooms or two kits are compared with each other.
 * It says little about people: a few ticks more or less in LATE move it by tens of points.
 *
 * `tools/rift-sim.mjs` bundles this file, so nothing in here needs the test runner or Node.
 */
import { BLOW_TICKS, touches } from '../app/game/rift/areas';
import { AREA_SHAPE, OWNER } from '../app/game/rift/codes';
import { HERO_RADIUS } from '../app/game/rift/collide';
import { KITS } from '../app/game/rift/data/kits';
import { EV, YOU } from '../app/game/rift/events';
import { TILE, idiv } from '../app/game/rift/fixed';
import { DODGE_COOLDOWN, DODGE_SPEED, DODGE_TICKS } from '../app/game/rift/hero';
import { encodeInput } from '../app/game/rift/input';
import { heroFromKit, kitOf } from '../app/game/rift/kit';
import { NO_MODS } from '../app/game/rift/mods';
import { roomSpec } from '../app/game/rift/rooms';
import type {
  ArchetypeId,
  BossId,
  HeroSpec,
  Outcome,
  RoomKind,
  RoomSpec,
} from '../app/game/rift/types';
import {
  AREA_CAP,
  EVENT_SIZE,
  FOE_CAP,
  H,
  KIND,
  SHOT_CAP,
  createWorld,
  outcome,
  stepWorld,
  type World,
} from '../app/game/rift/world';
import { escapeFrom, isHitOn, knownWarnings } from './rift-escape';
import { STAND, WAYS, angleOf, isOpen, isWarning, pace, placeAfter } from './rift-ways';

export { NO_MODS };

export type BotId = 'simple' | 'good';
/** Gives the input for the next tick. */
export type Bot = (w: World) => number;

/** A new decision every so many ticks, as nobody changes their mind sixty times a second. */
const DECIDE_EVERY = 6;
/** Foes closer than this make a bot step back, foes further than this make it come closer. */
const TOO_CLOSE = 2.5 * TILE;
const TOO_FAR = 5 * TILE;

/**
 * The simple bot notices a warning when only so many ticks are left: the last moment at which the
 * slowest Pokémon still gets out of the middle of a bite. It looks up only now and then, so often
 * that is too late. Larger warnings have a longer way out, see {@link lateOf}. The number follows
 * from the sizes (`bots.spec.ts`). Never tune it: how hard the game is belongs into the tables of
 * foes and waves.
 */
export const LATE = 15;
/** Units per tick of the slowest Pokémon there can be. */
const SLOWEST = 75;

/** {@link LATE} for warning `i`: ticks the slowest Pokémon needs from its middle to its rim. */
export function lateOf({ area }: World, i: number): number {
  const a = area.a[i]!;
  const b = area.b[i]!;
  return Math.max(LATE, Math.ceil((wayFromMiddle(area.shape[i]!, a, b) + HERO_RADIUS) / SLOWEST));
}

function wayFromMiddle(shape: number, a: number, b: number): number {
  if (shape === AREA_SHAPE.lane) return b;
  if (shape === AREA_SHAPE.ring) return idiv(a - b, 2);
  return shape === AREA_SHAPE.cone ? idiv(a, 2) : a;
}

/** The good bot needs so many ticks to react to something new. */
const REACTION = 12;
/** It dodges when something hits in so many ticks and walking does not help. */
const DODGE_AHEAD = 8;

const HOLD_ALL = 15;

/* -------------------------------------------------------------- what it sees */

/** Index of the nearest foe, or -1. */
function nearestFoe({ foe }: World, x: number, y: number): number {
  let best = -1;
  let least = Infinity;
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    const square = (foe.x[i]! - x) ** 2 + (foe.y[i]! - y) ** 2;
    if (square < least) [best, least] = [i, square];
  }
  return best;
}

/** The way that leads furthest from the nearest foe; along the walls if there is one. */
function wayBack(w: World): number {
  let best = STAND;
  let most = -1;
  for (let way = 0; way < WAYS; way++) {
    if (!isOpen(w, way, TILE)) continue;
    const [x, y] = placeAfter(w, way, 1.5 * TILE);
    const i = nearestFoe(w, x, y);
    const square = (w.foe.x[i]! - x) ** 2 + (w.foe.y[i]! - y) ** 2;
    if (square > most) [best, most] = [way, square];
  }
  return best;
}

function wayTo(w: World, toX: number, toY: number): number {
  let best = STAND;
  let least = Infinity;
  for (let way = 0; way < WAYS; way++) {
    if (!isOpen(w, way, TILE)) continue;
    const [x, y] = placeAfter(w, way, TILE);
    const square = (toX - x) ** 2 + (toY - y) ** 2;
    if (square < least) [best, least] = [way, square];
  }
  return best;
}

/** Keeps a distance at which most attacks reach. */
function usualWay(w: World): number {
  const { h, foe } = w;
  const i = nearestFoe(w, h[H.x]!, h[H.y]!);
  if (i < 0) return STAND;
  const square = (foe.x[i]! - h[H.x]!) ** 2 + (foe.y[i]! - h[H.y]!) ** 2;
  if (square < TOO_CLOSE ** 2) return wayBack(w);
  return square > TOO_FAR ** 2 ? wayTo(w, foe.x[i]!, foe.y[i]!) : STAND;
}

/* ------------------------------------------------------------------- danger */

/** How many of the warnings `isKnown` names would hit whoever walks `way` from now on. */
function hitsOn(w: World, way: number, isKnown: (i: number) => boolean): number {
  const speed = pace(w);
  let hits = 0;
  for (let i = 0; i < AREA_CAP; i++) {
    if (!isWarning(w, i) || !isKnown(i)) continue;
    const [x, y] = placeAfter(w, way, speed * w.area.windup[i]!);
    if (touches(w, i, x, y, HERO_RADIUS)) hits++;
  }
  return hits;
}

/** The way with the fewest hits, the wished one if there is no better; null if nothing threatens. */
function wayOut(w: World, wish: number, hits: (way: number) => number): number | null {
  let least = hits(wish);
  if (least === 0) return null;
  let best = wish;
  for (let n = 0; n < WAYS; n++) {
    // From the wished way to both sides.
    const turn = n % 2 ? (n + 1) / 2 : -n / 2;
    const way = (Math.max(0, wish) + turn + WAYS) % WAYS;
    if (!isOpen(w, way, TILE)) continue;
    const now = hits(way);
    if (now < least) [best, least] = [way, now];
  }
  return best;
}

function press(way: number, dodge: boolean): number {
  const angle = angleOf(Math.max(0, way));
  return encodeInput({ angle, moving: way !== STAND, dodge, attacks: HOLD_ALL });
}

/* ------------------------------------------------------------------ the bots */

const isBossRoom = ({ room }: World): boolean => room.kind === 'boss';

function simpleBot(late?: number): Bot {
  let way = STAND;
  let wait = 0;
  const isLate = (w: World) => (i: number) => w.area.windup[i]! <= (late ?? lateOf(w, i));
  return (w) => {
    if (wait-- <= 0) {
      wait = DECIDE_EVERY - 1;
      const wish = usualWay(w);
      if (isBossRoom(w)) {
        const escape = escapeFrom(w, knownWarnings(w, isLate(w)), wish);
        way = escape?.way ?? wish;
        if (escape) wait = Math.max(wait, Math.min(LATE, idiv(escape.length, pace(w))));
        return press(way, false);
      }
      const out = wayOut(w, wish, (one) => hitsOn(w, one, isLate(w)));
      way = out ?? wish;
      // Out of a warning it goes on for a moment, or it would step back into what is coming.
      if (out !== null) wait = LATE;
    }
    return press(way, false);
  };
}

/** Ticks until foe shot `i` hits somebody who walks `way`; 0 = it does not within `most`. */
function shotHits(w: World, i: number, way: number, most: number): number {
  const { shot } = w;
  const speed = pace(w);
  for (let t = 1; t <= most; t++) {
    const [x, y] = placeAfter(w, way, speed * t);
    const dx = shot.x[i]! + shot.vx[i]! * t - x;
    const dy = shot.y[i]! + shot.vy[i]! * t - y;
    if (dx * dx + dy * dy < (shot.r[i]! + HERO_RADIUS) ** 2) return t;
  }
  return 0;
}

function goodBot(): Bot {
  let way = STAND;
  let wait = 0;
  /** When it first saw what is in each place of the pool of shots. */
  const seenAt = new Int32Array(SHOT_CAP);
  const lifeAt = new Int32Array(SHOT_CAP);
  let threatened = false;

  const isKnownShot = (w: World, i: number): boolean =>
    w.shot.kind[i] !== 0 && w.shot.owner[i] === OWNER.foe && w.h[H.tick]! - seenAt[i]! >= REACTION;

  const lookAtShots = (w: World): void => {
    for (let i = 0; i < SHOT_CAP; i++) {
      const life = w.shot.kind[i] === 0 ? 0 : w.shot.life[i]!;
      // One that flies longer than the last is a new one.
      if (life > lifeAt[i]!) seenAt[i] = w.h[H.tick]!;
      lifeAt[i] = life;
    }
  };

  const isSeen = (w: World) => (i: number) => w.area.windupMax[i]! - w.area.windup[i]! >= REACTION;

  const hits = (w: World, one: number): number => {
    let count = hitsOn(w, one, isSeen(w));
    for (let i = 0; i < SHOT_CAP; i++) if (isKnownShot(w, i) && shotHits(w, i, one, 30)) count++;
    return count;
  };

  /** Something hits within the safe part of a dodge, however it goes on walking. */
  const mustDodge = (w: World): boolean => {
    const [x, y] = placeAfter(w, way, pace(w) * DODGE_AHEAD);
    for (let i = 0; i < AREA_CAP; i++) {
      if (!isWarning(w, i) || w.area.windup[i]! > DODGE_AHEAD) continue;
      if (touches(w, i, x, y, HERO_RADIUS)) return true;
    }
    for (let i = 0; i < SHOT_CAP; i++) {
      if (isKnownShot(w, i) && shotHits(w, i, way, DODGE_AHEAD)) return true;
    }
    return false;
  };

  /** The same in a boss room, where nobody shoots. */
  const playBoss: Bot = (w) => {
    const known = knownWarnings(w, isSeen(w));
    if (wait-- <= 0 || (!threatened && isHitOn(w, known, way))) {
      wait = DECIDE_EVERY - 1;
      const wish = usualWay(w);
      const escape = escapeFrom(w, known, wish);
      threatened = escape !== null;
      way = escape?.way ?? wish;
    }
    const soon = knownWarnings(w, (i) => w.area.windup[i]! <= DODGE_AHEAD);
    const canDodge = w.h[H.dodgeCd] === 0 && w.h[H.invulnT] === 0;
    return press(way, canDodge && isHitOn(w, soon, way));
  };

  return (w) => {
    if (isBossRoom(w)) return playBoss(w);
    lookAtShots(w);
    if (wait-- <= 0 || (!threatened && hits(w, way) > 0)) {
      wait = DECIDE_EVERY - 1;
      const wish = usualWay(w);
      const out = wayOut(w, wish, (one) => hits(w, one));
      threatened = out !== null;
      way = out ?? wish;
    }
    const dodge = w.h[H.dodgeCd] === 0 && w.h[H.invulnT] === 0 && mustDodge(w);
    // A dodge without a direction leads away from the nearest foe.
    return press(way, dodge);
  };
}

/**
 * `late` is only there to find out how much depends on {@link lateOf}: a fixed number of ticks
 * whatever the size; 0 = it ignores warnings.
 */
export function createBot(id: BotId, late?: number): Bot {
  return id === 'good' ? goodBot() : simpleBot(late);
}

/** What a dodge covers and how often it can: for whoever wants to compare bots with players. */
export const DODGE_REACH = {
  ticks: DODGE_TICKS,
  units: DODGE_TICKS * DODGE_SPEED,
  every: DODGE_COOLDOWN,
};

/* ------------------------------------------------------------------- playing */

/** The Pokémon you can play from the start. */
export const FREE_KITS: readonly number[] = KITS.filter((kit) => kit.free).map(
  (kit) => kit.species,
);

/** Whoever can hit you. */
export type FoeKind = ArchetypeId | BossId;
export type DamageSource = FoeKind | 'loss' | 'other';

export interface RoomResult {
  readonly room: number;
  readonly outcome: Outcome;
  readonly ticks: number;
  /** HP at the end. */
  readonly hp: number;
  /** The four Grass boons have done what they do once per run, now or before. */
  readonly revived: boolean;
  readonly kills: number;
  /** HP you lost, by who took them; `loss` = burn, poison and recoil. */
  readonly taken: Readonly<Partial<Record<DamageSource, number>>>;
  /** Attacks announced, by kind of foe. */
  readonly warnings: Readonly<Partial<Record<FoeKind, number>>>;
}

const KIND_NAMES = new Map(Object.entries(KIND).map(([name, kind]) => [kind, name as FoeKind]));

/** Who has just hit you: the foe behind a blow that lands in this tick, otherwise a shot. */
function sourceOfHit(w: World): DamageSource {
  const { area, foe, h, room } = w;
  // A boss is alone, and when its second phase begins its areas are gone at once.
  if (room.boss) return room.boss;
  for (let i = 0; i < AREA_CAP; i++) {
    if (area.shape[i] === 0 || area.owner[i] !== OWNER.foe || area.power[i] === 0) continue;
    if (area.windup[i] !== 0 || area.active[i] !== BLOW_TICKS) continue;
    if (!touches(w, i, h[H.x]!, h[H.y]!, HERO_RADIUS)) continue;
    return KIND_NAMES.get(foe.kind[area.source[i]!]!) ?? 'other';
  }
  return 'shooter';
}

/** One room from start to end. `ticks` is a limit for rooms that would never end. */
export function playRoom(
  room: RoomSpec,
  hero: HeroSpec,
  seed: string,
  bot: Bot,
  ticks = 36_000,
  after?: (w: World) => void,
): RoomResult {
  const w = createWorld(room, hero, seed);
  const taken: Partial<Record<DamageSource, number>> = {};
  const warnings: Partial<Record<FoeKind, number>> = {};
  const { h, ev } = w;
  while (h[H.tick]! < ticks && outcome(w) === 'running') {
    const before = h[H.taken]!;
    stepWorld(w, bot(w));
    let losses = 0;
    for (let e = 0; e < w.evN * EVENT_SIZE; e += EVENT_SIZE) {
      if (ev[e] === EV.warn) {
        const kind = KIND_NAMES.get(ev[e + 2]!)!;
        warnings[kind] = (warnings[kind] ?? 0) + 1;
      } else if (ev[e] === EV.loss && ev[e + 1] === YOU) losses += ev[e + 2]!;
    }
    const lost = h[H.taken]! - before;
    if (losses > 0) taken.loss = (taken.loss ?? 0) + Math.min(lost, losses);
    if (lost > losses) {
      const from = sourceOfHit(w);
      taken[from] = (taken[from] ?? 0) + lost - losses;
    }
    after?.(w);
  }
  return {
    room: room.room,
    outcome: outcome(w),
    ticks: h[H.tick]!,
    hp: h[H.hp]!,
    revived: h[H.revived] === 1,
    kills: h[H.kills]!,
    taken,
    warnings,
  };
}

/** What a run of rooms looks like; without `kind` all of them are fights. */
export interface FightPlan {
  readonly species: number;
  readonly bot: BotId;
  readonly rooms: readonly number[];
  readonly kind?: Extract<RoomKind, 'fight' | 'elite'>;
  /** Ticks instead of {@link lateOf} for the simple bot. */
  readonly late?: number;
}

/** Several rooms in a row, HP carried over, no boons. Ends with the first room that is not cleared. */
export function playRooms(plan: FightPlan, seed: string): readonly RoomResult[] {
  const kit = kitOf(plan.species)!;
  const results: RoomResult[] = [];
  let hp = kit.stats.hp;
  for (const room of plan.rooms) {
    const spec = roomSpec({ room, kind: plan.kind ?? 'fight', risk: 0, warnPct: 100 }, seed);
    const bot = createBot(plan.bot, plan.late);
    const result = playRoom(spec, heroFromKit(kit, NO_MODS, hp, false), seed, bot);
    results.push(result);
    if (result.outcome !== 'cleared') break;
    hp = result.hp;
  }
  return results;
}
