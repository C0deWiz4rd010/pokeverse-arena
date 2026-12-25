/** Validation of a stored run: null when it is damaged, so it is never half resumed. */
import { isRecord } from '../../../core/storage/guards';
import { isNationalDexId } from '../../../core/utils/dex';
import { SAFARI_REGIONS, WAYS } from './areas';
import { BAIT_UNREST, RANKS } from './risk';
import type { Catch, Last, Meeting, SafariState } from './types';

const MAX_STEPS = 30;
const MAX_BALLS = 22;
const MAX_KIT = 6;
const MAX_UNREST = 1000;
const MAX_POINTS = 20_000;
/** Points a catch can add at camp: 100, and half as much again for a mixed backpack. */
const MOST_PER_CATCH = 150;
/** Actions counted at most; a trip needs about 50. The rules stop there, so a run always loads. */
export const MAX_REV = 99_999;
const LASTS = ['caught', 'missed', 'fled', 'scare', 'camp'];

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isSpecies = (v: unknown): v is number => typeof v === 'number' && isNationalDexId(v);
const isAreaId = (v: unknown): v is number => isInt(v, 1, 1e6);

/** The numbers of a state and what they may be. */
const RANGES: Readonly<Record<string, readonly [min: number, max: number]>> = {
  rev: [0, MAX_REV],
  rank: [1, 5],
  kit: [0, MAX_KIT],
  at: [0, 2],
  walks: [0, MAX_STEPS],
  steps: [0, MAX_STEPS],
  balls: [0, MAX_BALLS],
  bait: [0, 5],
  looks: [0, 2],
  unrest: [0, MAX_UNREST],
  scares: [0, MAX_STEPS],
  camps: [0, MAX_STEPS],
  banked: [0, MAX_POINTS],
};

function numbers(v: Record<string, unknown>): Record<string, unknown> | null {
  const own: Record<string, unknown> = {};
  for (const [key, [min, max]] of Object.entries(RANGES)) {
    if (!isInt(v[key], min, max)) return null;
    own[key] = v[key];
  }
  return own;
}

function catches(v: unknown): Catch[] | null {
  if (!Array.isArray(v) || v.length > MAX_BALLS) return null;
  const own: Catch[] = [];
  for (const one of v as unknown[]) {
    if (!isRecord(one)) return null;
    const { id, p, a } = one;
    if (!isSpecies(id) || !isInt(p, 1, 100) || !isAreaId(a)) return null;
    own.push({ id, p, a });
  }
  return own;
}

function meeting(v: unknown): Meeting | null {
  if (!isRecord(v)) return null;
  const { id, level, throws, baited } = v;
  if (!isSpecies(id) || !isInt(level, 1, 100) || !isInt(throws, 0, MAX_BALLS)) return null;
  return typeof baited === 'boolean' ? { id, level, throws, baited } : null;
}

/** Undefined = damaged, for null is a good value. */
function last(v: unknown): Last | undefined {
  if (v === null) return null;
  if (!isRecord(v)) return undefined;
  const { t, id, p } = v;
  if (typeof t !== 'string' || !LASTS.includes(t)) return undefined;
  if (!isInt(id, 0, 1025) || !isInt(p, 0, MAX_POINTS)) return undefined;
  return { t: t as NonNullable<Last>['t'], id, p };
}

export function parseSafariState(raw: unknown): SafariState | null {
  if (!isRecord(raw) || raw['gen'] !== 1) return null;
  const { region, phase, areas, way, lookAt } = raw;
  const own = numbers(raw);
  const bag = catches(raw['bag']);
  const done = catches(raw['done']);
  const meet = meeting(raw['meet']);
  const said = last(raw['last']);
  if (!own || !bag || !done || said === undefined) return null;
  if (!meet && raw['meet'] !== null) return null;
  if (bag.length + done.length > MAX_BALLS) return null;
  if (!(SAFARI_REGIONS as readonly unknown[]).includes(region)) return null;
  if (!(WAYS as readonly unknown[]).includes(way)) return null;
  if (!Array.isArray(areas) || areas.length !== 3 || !areas.every(isAreaId)) return null;
  if (new Set(areas).size !== 3) return null;
  if (phase !== 'trail' && phase !== 'meet' && phase !== 'end') return null;
  const state = {
    ...own,
    gen: 1,
    region,
    phase,
    areas: [...areas],
    way,
    lookAt,
    bag,
    done,
    meet,
    last: said,
  } as unknown as SafariState;
  return fits(state) && staysReadable(state) ? state : null;
}

/** What the rules never produce would leave the player without a button that works. */
function fits({ phase, meet, balls, steps, walks, bag, lookAt }: SafariState): boolean {
  if ((phase === 'meet') !== (meet !== null)) return false;
  // The binoculars show the next step or nothing.
  if (lookAt !== 0 && lookAt !== walks + 1) return false;
  if (meet) return balls >= 1;
  return phase === 'end' ? bag.length === 0 : steps > 0;
}

/**
 * Whether the numbers stay in their ranges whatever the player does next. Each one may be fine
 * alone, but a run that breaks a range later would vanish from the save in the middle of play. So
 * what is there is counted together with what can still come. The rules never go beyond that.
 */
function staysReadable(s: SafariState): boolean {
  // Every camp, scare and step walked has cost a step.
  if (Math.max(s.walks, s.scares, s.camps) + s.steps > MAX_STEPS) return false;
  // Every catch and every throw has cost a ball.
  const open = s.balls + s.bag.length;
  if (open + s.done.length + (s.meet?.throws ?? 0) > MAX_BALLS) return false;
  if (s.unrest + s.steps * RANKS[s.rank].unrest + s.bait * BAIT_UNREST > MAX_UNREST) return false;
  return s.banked + open * MOST_PER_CATCH <= MAX_POINTS;
}
