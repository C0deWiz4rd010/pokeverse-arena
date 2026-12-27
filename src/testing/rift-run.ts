/**
 * Whole runs of Rift Hunter without a page: all 15 rooms with doors, cards, trader, rest and riddles,
 * played by the players of `rift-player.ts`. What they choose between the fights comes from the seed
 * and follows no plan, as with somebody who does not know the boons yet: a random door, a random
 * card, but a heal if there is one, and seven of ten riddles right.
 *
 * `tools/rift-sim.mjs --runs` bundles this file, so nothing in here needs the test runner or Node.
 */
import { SeededRng } from '../app/core/utils/rng';
import { BOON_IDS, familyOf } from '../app/game/rift/boons';
import { NO_HELP } from '../app/game/rift/help';
import { ITEM_IDS } from '../app/game/rift/items';
import { buildMap } from '../app/game/rift/map';
import { riddleOf } from '../app/game/rift/riddle';
import {
  BUY_HEAL,
  PRICES,
  healOf,
  heroSpec,
  maxHpOf,
  newRun,
  offersOf,
  reduceRun,
  restBoons,
  roomOf,
  SHOP_HEAL_PCT,
} from '../app/game/rift/run';
import type {
  Assist,
  BoonId,
  Build,
  FamilyId,
  ItemId,
  Perks,
  RiftAction,
  RiftState,
  RiskLevel,
  RoomSpec,
} from '../app/game/rift/types';
import { playRoom, type RoomResult } from './rift-bot';
import { createPlayer, type PlayerId } from './rift-player';

/** Below so many percent of your maximum HP a heal comes before a boon. */
const HURT_PCT = 60;
const RIDDLES_RIGHT = 0.7;

export interface RunPlan {
  readonly species: number;
  readonly player: PlayerId;
  /** What you have from the start: nothing, a boon, an item, or `set-` and a family. */
  readonly gift?: Gift;
  readonly risk?: RiskLevel;
  /** The help that is switched on; none unless given. */
  readonly assist?: Assist;
  /** What comes from the camp; nothing unless given. */
  readonly perks?: Perks;
  /** Ticks instead of `lateOf` for the simple bot. */
  readonly late?: number;
}

export type Gift = BoonId | ItemId | `set-${FamilyId}`;

export interface PlayedRoom extends RoomResult {
  readonly kind: RoomSpec['kind'];
  /** HP at the door, percent of the maximum. */
  readonly enteredPct: number;
}

export interface RunResult {
  readonly won: boolean;
  /** The room that had no end, which is a mistake in the game; usually null. */
  readonly endless: number | null;
  /** Rooms with foes, in order. The last one of a lost run is where it was lost. */
  readonly rooms: readonly PlayedRoom[];
  readonly state: RiftState;
}

const NO_PERKS: Perks = { hp: 0, rerolls: 0, sparks: 0, items: [] };

/** What a gift means as a build; the boons at ★1. */
export function buildOf(gift?: Gift): Build {
  if (!gift) return { boons: [], items: [] };
  if (ITEM_IDS.includes(gift as ItemId)) return { boons: [], items: [gift as ItemId] };
  const boons = BOON_IDS.filter((id) => id === gift || `set-${familyOf(id)}` === gift);
  if (boons.length === 0) throw new Error(`Rift has no gift called "${gift}"`);
  return { boons: boons.map((id) => ({ id, rank: 1 })), items: [] };
}

function startOf(plan: RunPlan): RiftState {
  const { species, gift, risk = 0, assist = NO_HELP, perks = NO_PERKS } = plan;
  const s = newRun({ species, risk, daily: false, assist, perks });
  const started = { ...s, build: buildOf(gift) };
  return { ...started, hp: maxHpOf(started) };
}

/** What somebody without a plan does between two rooms. */
function choose(s: RiftState, seed: string, rng: SeededRng): RiftAction {
  const isHurt = s.hp * 100 < maxHpOf(s) * HURT_PCT;
  switch (s.phase) {
    case 'fork':
      return { t: 'door', i: rng.int(0, buildMap(seed).doors[s.room + 1]!.length - 1) };
    case 'offer': {
      const heal = offersOf(s, seed).findIndex(({ t }) => t === 'heal');
      return { t: 'pick', i: heal >= 0 ? heal : rng.int(0, 2) };
    }
    case 'shop':
      if (isHurt && s.sparks >= PRICES.heal && healOf(s, SHOP_HEAL_PCT) > 0) {
        return { t: 'buy', i: BUY_HEAL };
      }
      return s.sparks >= PRICES.card ? { t: 'buy', i: rng.int(0, 2) } : { t: 'skip' };
    case 'rest':
      return { t: 'rest', i: isHurt || restBoons(s).length === 0 ? 0 : 1 };
    case 'riddle': {
      const { right } = riddleOf(s, seed);
      return { t: 'answer', i: rng.chance(RIDDLES_RIGHT) ? right : (right + 1) % 3 };
    }
    default:
      throw new Error(`nothing to choose in phase ${s.phase}`);
  }
}

function reduce(s: RiftState, action: RiftAction, seed: string): RiftState {
  const next = reduceRun(s, action, seed);
  if (next === s) throw new Error(`refused ${JSON.stringify(action)} in ${JSON.stringify(s)}`);
  return next;
}

const choicesOf = (seed: string): SeededRng => new SeededRng(`${seed}:choices`);

/** A whole run, from the first room to the end. */
export function playRun(plan: RunPlan, seed: string): RunResult {
  const rng = choicesOf(seed);
  const rooms: PlayedRoom[] = [];
  let s = startOf(plan);
  while (s.phase !== 'end') {
    if (s.phase !== 'room') {
      s = reduce(s, choose(s, seed, rng), seed);
      continue;
    }
    const room = roomOf(s, seed);
    const enteredPct = (100 * s.hp) / maxHpOf(s);
    const result = playRoom(room, heroSpec(s), seed, createPlayer(plan.player, plan.late));
    rooms.push({ ...result, kind: room.kind, enteredPct });
    if (result.outcome === 'running') return { won: false, endless: s.room, rooms, state: s };
    const { hp, revived, ticks, kills } = result;
    const isCleared = result.outcome === 'cleared';
    s = reduce(
      s,
      isCleared ? { t: 'cleared', hp, revived, ticks, kills } : { t: 'down', ticks, kills },
      seed,
    );
  }
  return { won: s.won, endless: null, rooms, state: s };
}

/** The rooms of the bosses. */
export const BOSS_ROOMS = [4, 9, 14] as const;

/**
 * One boss alone, met with the build somebody has there and `hpPct` percent of the maximum HP. The
 * fights before it are not played, so that every player comes to the door alike.
 */
export function playBoss(plan: RunPlan, room: number, hpPct: number, seed: string): PlayedRoom {
  const rng = choicesOf(seed);
  let s = startOf(plan);
  while (s.phase !== 'room' || s.room !== room) {
    const action: RiftAction =
      s.phase === 'room'
        ? { t: 'cleared', hp: maxHpOf(s), revived: false, ticks: 0, kills: 0 }
        : choose(s, seed, rng);
    s = reduce(s, action, seed);
  }
  s = { ...s, hp: Math.max(1, Math.round((maxHpOf(s) * hpPct) / 100)) };
  const spec = roomOf(s, seed);
  const player = createPlayer(plan.player, plan.late);
  return { ...playRoom(spec, heroSpec(s), seed, player), kind: spec.kind, enteredPct: hpPct };
}
