/** The rules of a run (docs/safari-contract.md, section 2). A refused action returns the same state. */
import { drawAreas, waysOf, type AreaTrio } from './areas';
import { MAX_CHANCE, catchChance, flees, isCaught, meetAt } from './encounter';
import { BAIT_UNREST, RANKS, SCARE_STEPS, START_STEPS, campCost, isScared, loadout } from './risk';
import { bagValue, isKnown, pointsNow, varietyOf } from './score';
import { MAX_REV } from './state';
import type {
  Meeting,
  Rank,
  SafariAction,
  SafariArea,
  SafariCtx,
  SafariRegion,
  SafariState,
  Way,
} from './types';

const nextRev = (s: SafariState): number => Math.min(MAX_REV, s.rev + 1);

type Change = Partial<Omit<SafariState, 'rev' | 'phase'>>;

/** A new run. The daily one is always on rank 1 and without equipment. */
export function startSafari(
  seed: string,
  region: SafariRegion,
  rank: Rank = 1,
  kit = 0,
): SafariState {
  const areas = drawAreas(seed, region);
  return {
    gen: 1,
    rev: 0,
    region: region.id,
    rank,
    kit,
    phase: 'trail',
    areas: [areas[0].id, areas[1].id, areas[2].id],
    at: 0,
    way: waysOf(areas[0])[0]!,
    walks: 0,
    steps: START_STEPS,
    ...loadout(rank, kit),
    lookAt: 0,
    unrest: 0,
    scares: 0,
    camps: 0,
    banked: 0,
    bag: [],
    done: [],
    meet: null,
    last: null,
  };
}

/** At camp, also at the start and after a scare: the only place to change the area. */
export const atCamp = (s: SafariState): boolean =>
  s.phase === 'trail' && s.bag.length === 0 && s.unrest === 0;

export const canCamp = (s: SafariState): boolean =>
  s.phase !== 'end' && (s.bag.length > 0 || s.unrest > 0) && s.steps >= campCost(s);

/** The three areas of a run, or null when the region file has changed and one of them is gone. */
export function areasOf(s: SafariState, region: SafariRegion): AreaTrio | null {
  const areas = s.areas.map((id) => region.areas.find((area) => area.id === id));
  return areas.every((area) => area !== undefined) ? (areas as unknown as AreaTrio) : null;
}

/** Chance and points of the next ball, as the buttons show them; null without a meeting. */
export function odds(
  s: SafariState,
  traits: SafariCtx['traits'],
): { readonly chance: number; readonly points: number } | null {
  const mon = s.meet && traits[s.meet.id - 1];
  if (!mon || !s.meet) return null;
  return {
    chance: catchChance(mon.capture, s.meet.baited),
    points: pointsNow(mon.capture, isKnown(s, mon.id)),
  };
}

/** What the binoculars show: who waits at the next step on each way. A scare is not shown. */
export function seenAhead(
  s: SafariState,
  seed: string,
  area: SafariArea,
): readonly (Pick<Meeting, 'id' | 'level'> & { readonly way: Way })[] {
  if (!s.lookAt) return [];
  return waysOf(area).map((way) => ({ way, ...meetAt(seed, s.lookAt, area.ways[way]) }));
}

/**
 * Written out, because the build turns a spread into a helper that is 40 times slower here, and a
 * simulation takes millions of steps. The compiler notices a field that is missing.
 */
const copyOf = (s: SafariState): SafariState => ({
  gen: s.gen,
  rev: s.rev,
  region: s.region,
  rank: s.rank,
  kit: s.kit,
  phase: s.phase,
  areas: s.areas,
  at: s.at,
  way: s.way,
  walks: s.walks,
  steps: s.steps,
  balls: s.balls,
  bait: s.bait,
  looks: s.looks,
  lookAt: s.lookAt,
  unrest: s.unrest,
  scares: s.scares,
  camps: s.camps,
  banked: s.banked,
  bag: s.bag,
  done: s.done,
  meet: s.meet,
  last: s.last,
});

/** The next state. Its phase follows from the rest; a run without steps ends by itself. */
function next(s: SafariState, change: Change): SafariState {
  const meet = change.meet === undefined ? s.meet : change.meet;
  const phase = meet ? 'meet' : 'trail';
  const to: SafariState = Object.assign(copyOf(s), change, { rev: nextRev(s), phase } as const);
  return meet || to.steps > 0 ? to : finish(to, false);
}

/** The run is over: the backpack counts in full or half, and its species are safe either way. */
function finish(s: SafariState, full: boolean): SafariState {
  const value = bagValue(s.bag);
  return {
    ...s,
    phase: 'end',
    meet: null,
    lookAt: 0,
    unrest: 0,
    banked: s.banked + (full ? value : Math.floor(value / 2)),
    bag: [],
    done: [...s.done, ...s.bag],
  };
}

function walk(s: SafariState, seed: string, area: SafariArea): SafariState | null {
  const spots = area.ways[s.way];
  if (!s.steps || !s.balls || !spots.length) return null;
  const walks = s.walks + 1;
  const steps = s.steps - 1;
  if (isScared(seed, walks, s.unrest)) {
    return next(s, {
      walks,
      steps: Math.max(0, steps - SCARE_STEPS),
      meet: null,
      lookAt: 0,
      unrest: 0,
      scares: s.scares + 1,
      bag: [],
      last: { t: 'scare', id: 0, p: bagValue(s.bag) },
    });
  }
  const { id, level } = meetAt(seed, walks, spots);
  return next(s, {
    walks,
    steps,
    lookAt: 0,
    unrest: s.unrest + RANKS[s.rank].unrest,
    meet: { id, level, throws: 0, baited: false },
    last: null,
  });
}

function ball(s: SafariState, seed: string, ctx: SafariCtx): SafariState | null {
  const { meet } = s;
  const now = odds(s, ctx.traits);
  if (!meet || !now || !s.balls) return null;
  const { id, throws } = meet;
  const balls = s.balls - 1;
  if (isCaught(seed, s.walks, throws, now.chance)) {
    const bag = [...s.bag, { id, p: now.points, a: s.areas[s.at] }];
    return next(s, { balls, bag, meet: null, last: { t: 'caught', id, p: now.points } });
  }
  // The last ball ends the meeting anyway, so an open meeting always has a ball.
  if (!balls) return next(s, { balls, meet: null, last: { t: 'missed', id, p: 0 } });
  if (flees(seed, s.walks, throws, RANKS[s.rank].flee)) {
    return next(s, { balls, meet: null, last: { t: 'fled', id, p: 0 } });
  }
  return next(s, {
    balls,
    meet: { ...meet, throws: throws + 1 },
    last: { t: 'missed', id, p: 0 },
  });
}

function bait(s: SafariState, ctx: SafariCtx): SafariState | null {
  const now = odds(s, ctx.traits);
  if (!s.meet || !now || s.meet.baited || !s.bait || now.chance >= MAX_CHANCE) return null;
  return next(s, {
    bait: s.bait - 1,
    unrest: s.unrest + BAIT_UNREST,
    meet: { ...s.meet, baited: true },
    last: null,
  });
}

function camp(s: SafariState): SafariState | null {
  if (!canCamp(s)) return null;
  const p = bagValue(s.bag);
  return next(s, {
    steps: s.steps - campCost(s),
    camps: s.camps + 1,
    unrest: 0,
    banked: s.banked + p,
    bag: [],
    done: [...s.done, ...s.bag],
    meet: null,
    last: { t: 'camp', id: varietyOf(s.bag), p },
  });
}

/** End the run now. It is always possible, so no run can get stuck. */
function end(s: SafariState, full: boolean): SafariState {
  const over = finish(s, full);
  const last = { t: 'camp', id: varietyOf(s.bag), p: over.banked - s.banked } as const;
  return { ...over, rev: nextRev(s), last };
}

/** Apply one action of the run with this `seed`. */
export function reduce(s: SafariState, a: SafariAction, seed: string, ctx: SafariCtx): SafariState {
  if (s.phase === 'end') return s;
  const region = ctx.region?.id === s.region ? ctx.region : null;
  const areas = region && areasOf(s, region);
  if (a.t === 'end') {
    // Nobody can walk on in an area that is gone, so that must not cost anything.
    return end(s, s.steps >= campCost(s) || (region !== null && !areas));
  }
  if (!areas) return s;
  return act(s, a, seed, ctx, areas) ?? s;
}

/** Every action but the end, which {@link reduce} allows even without areas. Null = refused. */
function act(
  s: SafariState,
  a: SafariAction,
  seed: string,
  ctx: SafariCtx,
  areas: AreaTrio,
): SafariState | null {
  switch (a.t) {
    case 'walk':
      return walk(s, seed, areas[s.at]);
    case 'ball':
      return ball(s, seed, ctx);
    case 'bait':
      return bait(s, ctx);
    case 'camp':
      return camp(s);
    case 'look':
      if (!s.looks || s.lookAt || !s.steps || !s.balls) return null;
      return next(s, { looks: s.looks - 1, lookAt: s.walks + 1 });
    case 'area': {
      if (!atCamp(s) || a.i === s.at) return null;
      // The way stays when the new area has it.
      const ways = waysOf(areas[a.i]);
      return next(s, { at: a.i, way: ways.includes(s.way) ? s.way : ways[0]! });
    }
    case 'way':
      if (a.way === s.way || !areas[s.at].ways[a.way].length) return null;
      return next(s, { way: a.way });
    case 'end':
      return null;
  }
}
