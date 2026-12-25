/**
 * A saved run back into a state (`docs/rift-contract.md`, sections 7 and 8). Nothing in a save can
 * be trusted: it may be old, cut off or written by hand.
 *
 * What says where you are (phase, room, path, Pokémon) must be right, otherwise there is no run to
 * go on with and the answer is null. Everything else is repaired: unknown boons and items are left
 * out, and numbers are brought back to what is possible in that room. What only the seed can tell
 * is put right by {@link fitToSeed}, which belongs behind it wherever the seed is known.
 */
import { asCount, isRecord } from '../../core/storage/guards';
import { BOON_IDS, familyOf } from './boons';
import { HELP_STEPS, strongerHelp } from './help';
import { ITEM_CAP, ITEM_IDS } from './items';
import { kitOf } from './kit';
import { LAST_ROOM, buildMap, doorCount, kindOf, placeOf } from './map';
import { COMFORT_SPARKS, PRICES, RIDDLE_SPARKS, rewardOf } from './rewards';
import { COUNT_MOST, DAILY_STARTS, maxHpOf } from './run';
import type { Assist, Build, ItemId, Perks, RiftMap, RiftState, RoomKind } from './types';

type Phase = RiftState['phase'];

const PHASES: readonly Phase[] = ['fork', 'room', 'offer', 'shop', 'rest', 'riddle', 'end'];
const LEVELS = [0, 1, 2, 3] as const;
const RISKS = [0, 1, 2, 3, 4, 5] as const;
const RANKS = [1, 2] as const;

const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const oneOf = <T>(values: readonly T[], value: unknown): T | undefined =>
  values.find((one) => one === value);

/** A whole number from `least` to `most`; what is none counts as `least`. */
function within(value: unknown, least: number, most: number): number {
  return Math.min(most, Math.max(least, asCount(value) ?? least));
}

/* ------------------------------------------------------------- where you are */

/** Whether a phase can happen in a room at all, whatever the seed. */
function canBeIn(phase: Phase, room: number): boolean {
  switch (phase) {
    case 'room':
      return placeOf(room) !== 'special';
    case 'shop':
    case 'rest':
    case 'riddle':
      return placeOf(room) === 'special';
    case 'offer':
      return room < LAST_ROOM;
    case 'fork':
      return room < LAST_ROOM && doorCount(room + 1) > 1;
    case 'end':
      return true;
  }
}

/** How many doors a room has is the same for every seed, so each step can be checked here. */
function asPath(value: unknown): readonly number[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > LAST_ROOM + 1) return null;
  const steps = Array.from(value, (one: unknown) => asCount(one) ?? -1);
  return steps.every((i, room) => i >= 0 && i < doorCount(room)) ? steps : null;
}

/* ---------------------------------------------------------- what is possible */

/** The least shards and the most of everything that the rooms before `end` can have given. */
function earnings(end: number): { least: number; most: number; sparks: number } {
  const sum = { least: 0, most: 0, sparks: 0 };
  for (let room = 0; room < end; room++) {
    const place = placeOf(room);
    if (place === 'special') {
      sum.sparks += RIDDLE_SPARKS;
      continue;
    }
    const low = rewardOf(place === 'boss' ? 'boss' : 'fight', room);
    const high = place === 'fight' ? rewardOf('elite', room) : low;
    sum.least += low.shards;
    sum.most += high.shards;
    sum.sparks += high.sparks;
  }
  return sum;
}

/**
 * Every room takes an action to get there, so `rev` is never lower. One that nobody can reach counts
 * for nothing: kept, or cut to a limit, it would beat the good save of another tab for ever.
 */
function asRev(value: unknown, room: number): number {
  const rev = asCount(value) ?? room;
  return rev > COUNT_MOST ? room : Math.max(room, rev);
}

/* ------------------------------------------------------------------- the parts */

function asItems(value: unknown, most: number): readonly ItemId[] {
  const known = list(value).flatMap((id) => oneOf(ITEM_IDS, id) ?? []);
  return [...new Set(known)].slice(0, most);
}

/** A boon that is there twice stays once, with the first rank. */
function asBuild(value: unknown): Build {
  const raw = isRecord(value) ? value : {};
  const boons = new Map<string, Build['boons'][number]>();
  for (const one of list(raw['boons'])) {
    if (!isRecord(one)) continue;
    const id = oneOf(BOON_IDS, one['id']);
    const rank = oneOf(RANKS, one['rank']) ?? 1;
    if (id && !boons.has(id)) boons.set(id, { id, rank });
  }
  return { boons: [...boons.values()], items: asItems(raw['items'], ITEM_CAP) };
}

function asPerks(value: unknown): Perks {
  const raw = isRecord(value) ? value : {};
  return {
    hp: oneOf(LEVELS, raw['hp']) ?? 0,
    rerolls: oneOf(LEVELS, raw['rerolls']) ?? 0,
    sparks: oneOf(LEVELS, raw['sparks']) ?? 0,
    items: asItems(raw['items'], ITEM_IDS.length),
  };
}

function asAssist(value: unknown): Assist {
  const raw = isRecord(value) ? value : {};
  return {
    tempo: oneOf(HELP_STEPS.tempo, raw['tempo']) ?? 100,
    warnPct: oneOf(HELP_STEPS.warnPct, raw['warnPct']) ?? 100,
    damagePct: oneOf(HELP_STEPS.damagePct, raw['damagePct']) ?? 100,
  };
}

/* -------------------------------------------------------------------- the run */

export function parseRun(raw: unknown): RiftState | null {
  if (!isRecord(raw)) return null;
  const phase = oneOf(PHASES, raw['phase']);
  const path = asPath(raw['path']);
  const room = asCount(raw['room']);
  const species = asCount(raw['species']);
  if (!phase || !path || room !== path.length - 1 || !canBeIn(phase, room)) return null;
  if (species === undefined || !kitOf(species)) return null;

  const daily = raw['daily'] === true;
  const won = phase === 'end' && room === LAST_ROOM && raw['won'] === true;
  const build = asBuild(raw['build']);
  const perks = asPerks(raw['perks']);
  const assist = asAssist(raw['assist']);
  // A run that ended may have ended before this room was done, and before a fight it is not.
  const isDone = won || (phase !== 'room' && phase !== 'end');
  const { least } = earnings(isDone ? room + 1 : room);
  const { most, sparks } = earnings(phase === 'room' ? room : room + 1);
  const mostSparks = COMFORT_SPARKS * perks.sparks + sparks;
  const mostRerolls = perks.rerolls + Math.floor(mostSparks / PRICES.reroll);
  const restarts = within(raw['restarts'], 0, COUNT_MOST);
  const mostStarts = daily ? DAILY_STARTS.defeat - (phase === 'end' ? 0 : 1) : COUNT_MOST;

  return {
    rev: asRev(raw['rev'], room),
    daily,
    phase,
    room,
    path,
    species,
    hp: within(raw['hp'], phase === 'end' && !won ? 0 : 1, maxHpOf({ species, build, perks })),
    sparks: within(raw['sparks'], 0, mostSparks),
    build,
    risk: oneOf(RISKS, raw['risk']) ?? 0,
    perks,
    assist,
    eased: strongerHelp(assist, asAssist(raw['eased'])),
    revived: raw['revived'] === true,
    rerolled: phase === 'offer' || phase === 'shop' ? within(raw['rerolled'], 0, mostRerolls) : 0,
    restarts,
    roomRestarts:
      placeOf(room) === 'special'
        ? 0
        : within(raw['roomRestarts'], 0, Math.min(restarts, mostStarts)),
    ticks: within(raw['ticks'], 0, COUNT_MOST),
    kills: within(raw['kills'], 0, COUNT_MOST),
    shards: within(raw['shards'], least, most),
    won,
  };
}

/* ------------------------------------------------------------------- the seed */

const SPECIAL_PHASES: Readonly<Partial<Record<RoomKind, readonly Phase[]>>> = {
  shop: ['shop', 'fork', 'end'],
  rest: ['rest', 'fork', 'end'],
  riddle: ['riddle', 'offer', 'fork', 'end'],
};

/**
 * A parsed state as it can be in a run with this seed; null when its phase does not fit the room behind
 * the door that was taken. What follows from the seed is put right: the shards are those of the rooms on
 * the path, and boons of families that are not in the run go. Call it after {@link parseRun}, which does
 * not know the seed. A state that fits comes back as the same object.
 */
export function fitToSeed(s: RiftState, seed: string): RiftState | null {
  const map = buildMap(seed);
  if (SPECIAL_PHASES[kindOf(s, map)]?.includes(s.phase) === false) return null;
  const shards = shardsOf(s, map);
  const boons = s.build.boons.filter(({ id }) => map.families.includes(familyOf(id)));
  if (shards === s.shards && boons.length === s.build.boons.length) return s;
  const build = { ...s.build, boons };
  return { ...s, shards, build, hp: Math.min(s.hp, maxHpOf({ ...s, build })) };
}

/** What the rooms on the path gave. */
function shardsOf({ path, phase, won, shards }: RiftState, map: RiftMap): number {
  const gives = path.map((_, room) => {
    const kind = kindOf({ room, path }, map);
    const fights = kind === 'fight' || kind === 'elite' || kind === 'boss';
    return fights ? rewardOf(kind, room).shards : 0;
  });
  const after = gives.reduce((sum, one) => sum + one, 0);
  const before = after - gives.at(-1)!;
  if (phase === 'room') return before;
  // A run that was lost or left ended before this room was done or after it, and only the save knows.
  if (phase === 'end' && !won && shards - before < after - shards) return before;
  return after;
}
