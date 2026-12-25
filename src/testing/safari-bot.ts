/**
 * Players for the Safari Expedition that need no hands, to measure what each decision is worth
 * (docs/safari-contract.md, sections 2.7 and 10). They press the same buttons as a person, through
 * `reduce`, and use only what the page shows: chance, points, risk and who lives on a way.
 *
 * All of them throw until the catch, stop without balls, and camp when 3 or fewer steps are left.
 */
import { waysOf } from '../app/game/modes/safari/areas';
import { catchChance } from '../app/game/modes/safari/encounter';
import {
  areasOf,
  atCamp,
  canCamp,
  odds,
  reduce,
  startSafari,
} from '../app/game/modes/safari/reduce';
import { isFinalStretch } from '../app/game/modes/safari/risk';
import { bagValue, isKnown, pointsNow } from '../app/game/modes/safari/score';
import type {
  Rank,
  SafariAction,
  SafariArea,
  SafariCtx,
  SafariRegion,
  SafariState,
  Way,
} from '../app/game/modes/safari/types';
import { SeededRng, streamRng } from '../app/core/utils/rng';

/** What a player knows when deciding about the camp. */
interface CampView {
  readonly state: SafariState;
  /** Meetings since the last camp or scare. */
  readonly meetings: number;
  /** For players who decide by feel. */
  readonly luck: SeededRng;
}

export interface SafariPlayer {
  /** Whether to go back to camp now; asked with something in the backpack only. */
  readonly camp: (view: CampView) => boolean;
  /** Takes the best way, or the best place at camp. Else the first one. */
  readonly way?: boolean;
  readonly place?: boolean;
  /** Leaves a Pokémon that is not worth a ball. */
  readonly leave?: boolean;
  /** Baits rare ones. */
  readonly bait?: boolean;
  /** Knows only the three most common species of a way, as on the area cards. */
  readonly cards?: boolean;
}

/** A ball should bring this many points; balls are kept for better ones. */
const WORTH = 22;
/** Balls per meeting to come (3 of 4 steps bring one) above which every throw is fine. */
const PLENTY = 2.7 * 0.75;
const BAIT_CHANCE = 44;
const BAIT_POINTS = 40;
/** Points at stake (risk times backpack) that send a good player to camp. */
const STAKE = 16;

const late = ({ state }: CampView): boolean => state.steps <= 3;

export const never: SafariPlayer = { camp: () => false };
/** Back to camp after so many meetings. */
export const after = (n: number): SafariPlayer => ({
  camp: (view) => late(view) || view.meetings >= n,
});
/** Throws at everything and camps by feel, the sooner the higher the number on the button. */
export const child: SafariPlayer = {
  camp: (view) => late(view) || view.luck.next() < view.state.unrest / 600,
};
export const good: SafariPlayer = {
  camp: (view) => late(view) || (view.state.unrest * bagValue(view.state.bag)) / 1000 > STAKE,
  way: true,
  place: true,
  leave: true,
  bait: true,
};

export interface SafariResult {
  readonly state: SafariState;
  readonly points: number;
  readonly meetings: number;
  /** Whether there was still a step to decide about in the final stretch. */
  readonly stretch: boolean;
}

export interface SafariSetup {
  readonly rank?: Rank;
  readonly kit?: number;
  /** Sees every action that was accepted, with the state after it. */
  readonly watch?: (action: SafariAction, state: SafariState) => void;
}

/** One whole run. */
export function playSafari(
  seed: string,
  region: SafariRegion,
  traits: SafariCtx['traits'],
  player: SafariPlayer,
  { rank = 1, kit = 0, watch }: SafariSetup = {},
): SafariResult {
  const ctx: SafariCtx = { region, traits };
  const luck = streamRng(seed, 'player', 0);
  let state = startSafari(seed, region, rank, kit);
  const areas = areasOf(state, region)!;
  let meetings = 0;
  let sinceCamp = 0;
  let stretch = false;

  const press = (action: SafariAction): void => {
    const next = reduce(state, action, seed, ctx);
    // A refusal would be asked for again and again.
    if (next === state) throw new Error(`refused: ${JSON.stringify(action)}`);
    state = next;
    watch?.(action, state);
  };
  // What a way is worth changes only with what was caught, not with every step.
  let valued = { bag: state.bag, done: state.done, ways: new Map<number, WayValue>() };
  const values = (area: SafariArea): WayValue => {
    const { bag, done } = state;
    if (valued.bag !== bag || valued.done !== done) valued = { bag, done, ways: new Map() };
    let value = valued.ways.get(area.id);
    if (!value) valued.ways.set(area.id, (value = bestWay(state, area, player, traits)));
    return value;
  };
  const choosePlace = (): void => {
    if (!player.place) return;
    const worth = areas.map((area) => values(area).worth);
    const i = worth.indexOf(Math.max(...worth)) as 0 | 1 | 2;
    if (i !== state.at) press({ t: 'area', i });
  };

  choosePlace();
  while (state.phase !== 'end') {
    if (state.meet && !isLeft(state, player, traits)) {
      press({ t: wantsBait(state, player, traits) ? 'bait' : 'ball' });
      continue;
    }
    if (!state.balls || !state.steps) {
      press({ t: 'end' });
      continue;
    }
    stretch ||= isFinalStretch(state);
    if (canCamp(state) && state.bag.length && player.camp({ state, meetings: sinceCamp, luck })) {
      press({ t: 'camp' });
      sinceCamp = 0;
      if (atCamp(state)) choosePlace();
      continue;
    }
    const way = player.way ? values(areas[state.at]).way : waysOf(areas[state.at])[0]!;
    if (way !== state.way) press({ t: 'way', way });
    press({ t: 'walk' });
    if (state.meet) {
      meetings++;
      sinceCamp++;
    } else {
      sinceCamp = 0;
      if (atCamp(state)) choosePlace();
    }
  }
  return { state, points: state.banked, meetings, stretch };
}

interface WayValue {
  readonly way: Way;
  readonly worth: number;
}

/** The way with the best mean of what a ball brings beyond {@link WORTH}. */
function bestWay(
  state: SafariState,
  area: SafariArea,
  { cards }: SafariPlayer,
  traits: SafariCtx['traits'],
): WayValue {
  let best: WayValue | null = null;
  for (const way of waysOf(area)) {
    let sum = 0;
    let weights = 0;
    for (const [id, weight] of cards ? area.ways[way].slice(0, 3) : area.ways[way]) {
      const { capture } = traits[id - 1]!;
      const points = pointsNow(capture, isKnown(state, id));
      sum += weight * Math.max(0, (points * catchChance(capture, false)) / 100 - WORTH);
      weights += weight;
    }
    const worth = sum / weights;
    if (!best || worth > best.worth) best = { way, worth };
  }
  return best!;
}

function isLeft(state: SafariState, { leave }: SafariPlayer, traits: SafariCtx['traits']): boolean {
  const now = odds(state, traits)!;
  return (
    leave === true && (now.points * now.chance) / 100 < WORTH && state.balls < PLENTY * state.steps
  );
}

function wantsBait(
  state: SafariState,
  { bait }: SafariPlayer,
  traits: SafariCtx['traits'],
): boolean {
  const now = odds(state, traits)!;
  return (
    bait === true &&
    state.bait > 0 &&
    !state.meet!.baited &&
    now.chance <= BAIT_CHANCE &&
    now.points >= BAIT_POINTS
  );
}
