/**
 * The course of a run (`docs/rift-contract.md`, section 7). Everything that happens between two
 * fights is one action on one small state; map, rooms, cards and riddles follow from the seed and
 * are worked out again whenever they are needed.
 *
 * An action that does not fit the phase, costs more than you have or points nowhere gives back the
 * same object. Every other one raises `rev` by one, so the higher `rev` of two saves is the newer.
 */
import { idiv } from './fixed';
import { isHelp, strongerHelp } from './help';
import { LAST_ROOM, buildMap, kindOf } from './map';
import { applyOffer, rollOffer, rollShop, type Offers } from './offers';
import {
  COMFORT_SPARKS,
  PRICES,
  REST_HEAL_PCT,
  RIDDLE_SPARKS,
  SHOP_HEAL_PCT,
  rewardOf,
} from './rewards';
import { riddleOf } from './riddle';
import { warnPctAt } from './risk';
import { roomSpec } from './rooms';
import { healOf, maxHpOf } from './run-hero';
import type { Build, Offer, RiftAction, RiftState, RoomKind, RoomSpec } from './types';

export { PRICES, REST_HEAL_PCT, REWARDS, SHOP_HEAL_PCT, rewardOf } from './rewards';
export { healOf, heroSpec, maxHpOf } from './run-hero';

/** Nobody plays that long; the limit only keeps broken numbers out of the save. */
export const COUNT_MOST = 100_000_000;

/** The third start of one room in the Daily Run is a defeat, the second costs half your HP. */
export const DAILY_STARTS = { half: 2, defeat: 3 } as const;

/* ---------------------------------------------------------------- starting */

export function newRun(
  o: Pick<RiftState, 'species' | 'risk' | 'assist' | 'perks' | 'daily'>,
): RiftState {
  const { species, risk, assist, perks, daily } = o;
  const build: Build = { boons: [], items: [] };
  return {
    rev: 0,
    daily,
    phase: 'room',
    room: 0,
    path: [0],
    species,
    hp: maxHpOf({ species, build, perks }),
    sparks: COMFORT_SPARKS * perks.sparks,
    build,
    risk,
    perks,
    assist,
    eased: assist,
    revived: false,
    rerolled: 0,
    restarts: 0,
    roomRestarts: 0,
    ticks: 0,
    kills: 0,
    shards: 0,
    won: false,
  };
}

/* ------------------------------------------------- what the state stands for */

/** The fight of this state. A special room has none, so asking for it is a mistake in the code. */
export function roomOf(s: RiftState, seed: string): RoomSpec {
  const kind = kindOf(s, buildMap(seed));
  if (!isFight(kind)) throw new Error(`Rift room ${s.room} is no fight but a ${kind}`);
  const { room, risk, assist } = s;
  return roomSpec({ room, kind, risk, warnPct: warnPctAt(assist.warnPct, risk) }, seed);
}

function isFight(kind: RoomKind): kind is RoomSpec['kind'] {
  return kind === 'fight' || kind === 'elite' || kind === 'boss';
}

/** The cards on the table, in the phases `offer` and `shop`. */
export function offersOf(s: RiftState, seed: string): Offers {
  const { families } = buildMap(seed);
  return s.phase === 'shop' ? rollShop(s, families, seed) : rollOffer(s, families, seed);
}

/** What new cards cost now: the camp makes the first ones after a fight free, never at the trader. */
export function rerollPrice({ phase, rerolled, perks }: RiftState): number {
  return phase === 'offer' && rerolled < perks.rerolls ? 0 : PRICES.reroll;
}

/* ------------------------------------------------------------- the reducer */

export function reduceRun(s: RiftState, a: RiftAction, seed: string): RiftState {
  const next = s.phase === 'end' ? s : (step(s, a, seed) ?? s);
  return next === s ? s : { ...next, rev: s.rev + 1 };
}

/** The state after the action, without the new `rev`; null when it does not fit. */
function step(s: RiftState, a: RiftAction, seed: string): RiftState | null {
  switch (a.t) {
    case 'assist':
      return help(s, a.assist);
    case 'quit':
      return end(s.phase === 'room' ? counted(s, a) : s);
    case 'cleared':
      return s.phase === 'room' ? cleared(s, a, seed) : null;
    case 'down':
      return s.phase === 'room' ? end({ ...counted(s, a), hp: 0 }) : null;
    case 'resume':
      return s.phase === 'room' ? resumed(s) : null;
    case 'door':
      return s.phase === 'fork' ? enter(s, a.i, seed) : null;
    case 'pick':
      return s.phase === 'offer' ? picked(s, a.i, seed) : null;
    case 'reroll':
      return s.phase === 'offer' || s.phase === 'shop' ? relaid(s, rerollPrice(s)) : null;
    case 'buy':
      return s.phase === 'shop' ? bought(s, a.i, seed) : null;
    case 'rest':
      return s.phase === 'rest' ? rested(s, a.i, seed) : null;
    case 'answer':
      return s.phase === 'riddle' ? answered(s, a.i, seed) : null;
    case 'skip':
      return s.phase === 'shop' || s.phase === 'rest' ? onward(s, seed) : null;
    default:
      return null;
  }
}

/* --------------------------------------------------------- on the way */

const PHASE: Readonly<Record<RoomKind, RiftState['phase']>> = {
  fight: 'room',
  elite: 'room',
  boss: 'room',
  shop: 'shop',
  rest: 'rest',
  riddle: 'riddle',
};

/** Through door `i` into the next room. */
function enter(s: RiftState, i: number, seed: string): RiftState | null {
  const room = s.room + 1;
  const kind = buildMap(seed).doors[room]?.[i];
  if (!kind) return null;
  return { ...s, phase: PHASE[kind], room, path: [...s.path, i], rerolled: 0, roomRestarts: 0 };
}

/** This room is done: to the doors, or straight on where there is only one. */
function onward(s: RiftState, seed: string): RiftState | null {
  if (buildMap(seed).doors[s.room + 1]?.length === 1) return enter(s, 0, seed);
  return { ...s, phase: 'fork', rerolled: 0 };
}

function end(s: RiftState, won = false): RiftState {
  return { ...s, phase: 'end', rerolled: 0, won };
}

/* ------------------------------------------------------------- after a fight */

/** A whole number from `least` to `most`, whatever the fight reports. */
function whole(value: number, least: number, most: number): number {
  return Number.isNaN(value) ? least : Math.min(most, Math.max(least, Math.trunc(value)));
}

/** With time and foes of the fight that has just ended, however it ended. */
function counted(
  s: RiftState,
  { ticks = 0, kills = 0 }: { readonly ticks?: number; readonly kills?: number },
): RiftState {
  return {
    ...s,
    ticks: Math.min(COUNT_MOST, s.ticks + whole(ticks, 0, COUNT_MOST)),
    kills: Math.min(COUNT_MOST, s.kills + whole(kills, 0, COUNT_MOST)),
  };
}

function cleared(
  s: RiftState,
  a: Extract<RiftAction, { t: 'cleared' }>,
  seed: string,
): RiftState | null {
  const kind = kindOf(s, buildMap(seed));
  if (!isFight(kind)) return null;
  const reward = rewardOf(kind, s.room);
  const after: RiftState = {
    ...counted(s, a),
    hp: whole(a.hp, 1, maxHpOf(s)),
    // Grass set 4 works once per run, so what has happened stays.
    revived: s.revived || a.revived,
    sparks: s.sparks + reward.sparks,
    shards: s.shards + reward.shards,
  };
  return s.room === LAST_ROOM ? end(after, true) : { ...after, phase: 'offer', rerolled: 0 };
}

/**
 * A reload in the middle of a fight starts the room again. That is free, but the Daily Run is the
 * same for everybody: there the second time costs half the HP and the third time is a defeat.
 */
function resumed(s: RiftState): RiftState {
  const roomRestarts = Math.min(COUNT_MOST, s.roomRestarts + 1);
  const again = { ...s, restarts: Math.min(COUNT_MOST, s.restarts + 1), roomRestarts };
  if (!s.daily || roomRestarts < DAILY_STARTS.half) return again;
  if (roomRestarts >= DAILY_STARTS.defeat) return end({ ...again, hp: 0 });
  return { ...again, hp: Math.max(1, idiv(s.hp, 2)) };
}

/** Help can change at any time; the strongest that was ever switched on is remembered. */
function help(s: RiftState, assist: RiftState['assist']): RiftState | null {
  if (!isHelp(assist)) return null;
  const { tempo, warnPct, damagePct } = assist;
  const old = s.assist;
  if (tempo === old.tempo && warnPct === old.warnPct && damagePct === old.damagePct) return null;
  const chosen = { tempo, warnPct, damagePct };
  return { ...s, assist: chosen, eased: strongerHelp(s.eased, chosen) };
}

/* ---------------------------------------------------- cards, trader, rest */

/** With another build. Whoever gets a higher maximum gains the same amount of HP. */
function withBuild(s: RiftState, build: Build): RiftState {
  const grown = maxHpOf({ ...s, build }) - maxHpOf(s);
  return { ...s, build, hp: s.hp + Math.max(0, grown) };
}

function healed(s: RiftState, pct: number): RiftState {
  return { ...s, hp: s.hp + healOf(s, pct) };
}

function withCard(s: RiftState, card: Offer): RiftState {
  return card.t === 'heal' ? healed(s, card.pct) : withBuild(s, applyOffer(s.build, card));
}

function picked(s: RiftState, i: number, seed: string): RiftState | null {
  const card = offersOf(s, seed)[i];
  return card ? onward(withCard(s, card), seed) : null;
}

/** Other cards for `price` Sparks. */
function relaid(s: RiftState, price: number): RiftState | null {
  if (s.sparks < price) return null;
  return { ...s, sparks: s.sparks - price, rerolled: s.rerolled + 1 };
}

/** Which button of the trader is the heal; 0–2 are the cards. */
export const BUY_HEAL = 3;

function bought(s: RiftState, i: number, seed: string): RiftState | null {
  if (i === BUY_HEAL) {
    // Sparks for nothing would be a trap.
    if (s.sparks < PRICES.heal || healOf(s, SHOP_HEAL_PCT) === 0) return null;
    return { ...healed(s, SHOP_HEAL_PCT), sparks: s.sparks - PRICES.heal };
  }
  const card = offersOf(s, seed)[i];
  if (!card || (card.t === 'heal' && healOf(s, card.pct) === 0)) return null;
  // New cards after each one, so that it need not be saved which of them are gone.
  return relaid(withCard(s, card), PRICES.card);
}

/** Boons that a rest can raise, in the order in which the actions `rest` 1, 2, 3 … count them. */
export function restBoons({ build }: Pick<RiftState, 'build'>): Build['boons'] {
  return build.boons.filter(({ rank }) => rank === 1);
}

/** 0 heals, also when nothing is missing, so that everybody gets out; n raises the n-th boon. */
function rested(s: RiftState, i: number, seed: string): RiftState | null {
  if (i === 0) return onward(healed(s, REST_HEAL_PCT), seed);
  const boon = restBoons(s)[i - 1];
  if (!boon) return null;
  return onward(withCard(s, { t: 'boon', id: boon.id, rank: 2 }), seed);
}

function answered(s: RiftState, i: number, seed: string): RiftState | null {
  const { answers, right } = riddleOf(s, seed);
  if (!answers[i]) return null;
  if (i === right) return { ...s, phase: 'offer', rerolled: 0 };
  return onward({ ...s, sparks: s.sparks + RIDDLE_SPARKS }, seed);
}
