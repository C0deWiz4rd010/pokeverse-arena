import { extendBridge } from './bridge';
import { canCheck, correctPlaces, lineupSorted, lockedPlaces, moveCard } from './lineup';
import { CRY_TRIES, DOSSIER_GUESSES, PUZZLES, cryMisses, statusOf } from './score';
import type {
  BridgeState,
  CryState,
  DaybookAction,
  DaybookCtx,
  DaybookState,
  DaybookStep,
  DossierState,
  LineupState,
} from './types';

export type DossierHint = 'genus' | 'types' | 'size' | 'look' | 'silhouette';

const LADDER: readonly DossierHint[] = ['genus', 'types', 'size', 'look', 'silhouette'];
/** Species whose genus names their family, in both languages (a spec checks the data). */
export const NO_GENUS_HINT: ReadonlySet<number> = new Set([96, 97, 439]);

/** The hints of a species, in the order they are revealed. */
export const dossierLadder = (answer: number): readonly DossierHint[] =>
  NO_GENUS_HINT.has(answer) ? LADDER.slice(1) : LADDER;

const isNewGuess = (guesses: readonly number[], id: number, ctx: DaybookCtx): boolean =>
  !!ctx.traits[id - 1] && !guesses.includes(id);

function dossier(s: DossierState, a: DaybookAction, ctx: DaybookCtx): DossierState | null {
  if (a.t === 'hint') {
    return s.hints < dossierLadder(s.answer).length ? { ...s, hints: s.hints + 1 } : null;
  }
  if (a.t === 'giveUp') return { ...s, status: 'failed' };
  if (a.t !== 'guess' || !isNewGuess(s.guesses, a.id, ctx)) return null;
  const guesses = [...s.guesses, a.id];
  const status =
    a.id === s.answer ? 'solved' : guesses.length >= DOSSIER_GUESSES ? 'failed' : 'open';
  return { ...s, guesses, status };
}

function cry(s: CryState, a: DaybookAction, ctx: DaybookCtx): CryState | null {
  if (a.t === 'card') return s.mode === 'audio' ? { ...s, mode: 'card' } : null;
  if (a.t === 'giveUp') return { ...s, status: 'failed' };
  if (a.t !== 'guess' || !isNewGuess(s.guesses, a.id, ctx)) return null;
  const next = { ...s, guesses: [...s.guesses, a.id] };
  if (a.id === s.answer) return { ...next, status: 'solved' };
  return cryMisses(next, ctx.traits) >= CRY_TRIES ? { ...next, status: 'failed' } : next;
}

function lineup(s: LineupState, a: DaybookAction, ctx: DaybookCtx): LineupState | null {
  if (a.t === 'giveUp') return { ...s, status: 'failed' };
  const sorted = lineupSorted(s.ids, s.key, ctx.traits);
  if (a.t === 'move') {
    const order = moveCard(s.order, a.id, a.to, lockedPlaces(s.first, sorted));
    return order ? { ...s, order } : null;
  }
  if (a.t !== 'check' || !canCheck(s)) return null;
  const checks = s.checks === 0 ? 1 : 2;
  const right = correctPlaces(s.order, sorted).every(Boolean);
  return {
    ...s,
    first: s.first ?? s.order,
    checks,
    status: right ? 'solved' : checks === 2 ? 'failed' : 'open',
  };
}

function bridge(s: BridgeState, a: DaybookAction, ctx: DaybookCtx): BridgeState | null {
  if (a.t === 'giveUp') return { ...s, status: 'failed' };
  if (a.t === 'undo') {
    return s.path.length > 1 ? { ...s, path: s.path.slice(0, -1), undos: s.undos + 1 } : null;
  }
  if (a.t !== 'stepTo') return null;
  const path = extendBridge(ctx.traits, s.path, s.goal, a.id);
  return path ? { ...s, path, status: path.includes(s.goal) ? 'solved' : 'open' } : null;
}

const PARTS = { dossier, cry, lineup, bridge } as const;

/** Apply one action. An illegal one returns the same object, so `rev` counts real changes. */
export function reduce(s: DaybookState, a: DaybookAction, ctx: DaybookCtx): DaybookState {
  if (s.screen === 'result') return s;
  if (s.screen === 'solved') {
    if (a.t !== 'next') return s;
    return s.step === 3
      ? { ...s, rev: s.rev + 1, screen: 'result' }
      : { ...s, rev: s.rev + 1, step: (s.step + 1) as DaybookStep, screen: 'solve' };
  }
  const kind = PUZZLES[s.step]!;
  const part = PARTS[kind] as (p: unknown, a: DaybookAction, c: DaybookCtx) => object | null;
  const next = part(s[kind], a, ctx);
  if (!next) return s;
  const changed = { ...s, rev: s.rev + 1, [kind]: next } as DaybookState;
  return statusOf(changed, s.step) === 'open' ? changed : { ...changed, screen: 'solved' };
}
