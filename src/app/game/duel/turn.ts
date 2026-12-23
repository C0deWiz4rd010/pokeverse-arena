import { other } from '../engine/core-shared';
import type { SideIndex, TeamAction } from '../engine';
import { withSide, type DuelRules, type Pair } from './types';

/*
 * Who holds the device and what may be on the screen. A choice lives only in the flow until both
 * are in; the view never shows `locked` or `sends`.
 */

export type Phase =
  /** An opaque screen between the two players. */
  | { readonly k: 'curtain'; readonly side: SideIndex; readonly for: 'pick' | 'send' }
  | { readonly k: 'pick'; readonly side: SideIndex }
  /** A replacement; private only when the other player still has to choose one as well. */
  | { readonly k: 'send'; readonly side: SideIndex; readonly private: boolean }
  /** Both are in: the device goes where both can see it. */
  | { readonly k: 'ready' }
  | { readonly k: 'resolving' }
  /** The turn has played; both look at the result before the next curtain. */
  | { readonly k: 'review' }
  | { readonly k: 'over'; readonly winner: SideIndex };

export interface Flow {
  readonly phase: Phase;
  /** Who chose last and so holds the device; that player starts the next turn. */
  readonly holder: SideIndex;
  readonly locked: Pair<TeamAction | null>;
  /** Who still has to replace a Pokémon. */
  readonly owe: Pair<boolean>;
  readonly sends: Pair<number | null>;
}

export type FlowInput =
  /** The named player took the device and opens the curtain. */
  | { readonly t: 'open' }
  | { readonly t: 'lock'; readonly side: SideIndex; readonly action: TeamAction }
  | { readonly t: 'send'; readonly side: SideIndex; readonly to: number }
  /** Show what both have chosen. */
  | { readonly t: 'play' }
  | {
      readonly t: 'settled';
      readonly owe: Pair<boolean>;
      readonly winner: SideIndex | null;
    }
  | { readonly t: 'next' }
  /** The page went into the background: whoever comes back may be the other player. */
  | { readonly t: 'hide' };

export type Command =
  | { readonly t: 'turn'; readonly actions: Pair<TeamAction> }
  | { readonly t: 'send'; readonly sends: Pair<number | null> };

export interface Step {
  readonly flow: Flow;
  readonly run?: Command;
}

export function startFlow(first: SideIndex): Flow {
  return {
    phase: { k: 'curtain', side: first, for: 'pick' },
    holder: first,
    locked: [null, null],
    owe: [false, false],
    sends: [null, null],
  };
}

/** The next state; an input that does not fit the phase returns the same flow object. */
export function advance(flow: Flow, input: FlowInput, rules: Pick<DuelRules, 'tera'>): Step {
  const { phase } = flow;
  switch (input.t) {
    case 'open':
      if (phase.k !== 'curtain') break;
      return to(
        flow,
        phase.for === 'pick'
          ? { k: 'pick', side: phase.side }
          : { k: 'send', side: phase.side, private: true },
      );
    case 'lock':
      if (phase.k === 'pick' && phase.side === input.side) return lock(flow, input, rules);
      break;
    case 'send':
      if (phase.k === 'send' && phase.side === input.side) return send(flow, input, phase.private);
      break;
    case 'play':
      if (phase.k === 'ready') return play(flow);
      break;
    case 'settled':
      if (phase.k === 'resolving') return to(flow, afterwards(input), { owe: input.owe });
      break;
    case 'next':
      if (phase.k !== 'review') break;
      return to(flow, {
        k: 'curtain',
        side: flow.holder,
        for: flow.owe[0] && flow.owe[1] ? 'send' : 'pick',
      });
    case 'hide':
      if (phase.k === 'pick') return to(flow, { k: 'curtain', side: phase.side, for: 'pick' });
      if (phase.k === 'send' && phase.private)
        return to(flow, { k: 'curtain', side: phase.side, for: 'send' });
      break;
  }
  return { flow };
}

function to(flow: Flow, phase: Phase, change: Partial<Flow> = {}): Step {
  return { flow: { ...flow, ...change, phase } };
}

function lock(
  flow: Flow,
  { side, action }: { side: SideIndex; action: TeamAction },
  rules: Pick<DuelRules, 'tera'>,
): Step {
  const allowed = action.type === 'move' && !rules.tera ? { ...action, tera: false } : action;
  const locked = withSide(flow.locked, side, allowed);
  const next: Phase = locked[other(side)]
    ? { k: 'ready' }
    : { k: 'curtain', side: other(side), for: 'pick' };
  return to(flow, next, { locked, holder: side });
}

function send(
  flow: Flow,
  { side, to: target }: { side: SideIndex; to: number },
  isPrivate: boolean,
): Step {
  const sends = withSide(flow.sends, side, target);
  if (!isPrivate) return replace(flow, sends, side);
  const next: Phase =
    sends[other(side)] === null ? { k: 'curtain', side: other(side), for: 'send' } : { k: 'ready' };
  return to(flow, next, { sends, holder: side });
}

/** Hand the choices to the battle and forget them. */
function replace(flow: Flow, sends: Pair<number | null>, holder: SideIndex): Step {
  return {
    ...to(flow, { k: 'resolving' }, { sends: [null, null], holder }),
    run: { t: 'send', sends },
  };
}

function play(flow: Flow): Step {
  const [a, b] = flow.locked;
  if (flow.sends[0] !== null || flow.sends[1] !== null)
    return replace(flow, flow.sends, flow.holder);
  if (!a || !b) return { flow };
  return {
    ...to(flow, { k: 'resolving' }, { locked: [null, null] }),
    run: { t: 'turn', actions: [a, b] },
  };
}

function afterwards(input: { owe: Pair<boolean>; winner: SideIndex | null }): Phase {
  if (input.winner !== null) return { k: 'over', winner: input.winner };
  // Only one player has to choose: nothing to hide, and the board stays in view.
  if (input.owe[0] !== input.owe[1])
    return { k: 'send', side: input.owe[0] ? 0 : 1, private: false };
  return { k: 'review' };
}
