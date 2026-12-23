/** Validation of a stored run: null when it is damaged, so it is never half resumed. */
import { isRecord } from '../../../core/storage/guards';
import { NATIONAL_DEX_MAX } from '../../../core/utils/dex';
import { MAX_LINKS } from './bridge';
import { LINEUP_SIZE } from './lineup';
import { DOSSIER_GUESSES, PUZZLES } from './score';
import type {
  BridgeState,
  CryState,
  DaybookState,
  DossierState,
  LineupState,
  Status,
} from './types';

const MAX_HINTS = 5;
/** Three counted tries and the free one. */
const CRY_GUESSES = 4;

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
const isId = (v: unknown): v is number => isInt(v, 1, NATIONAL_DEX_MAX);
const isStatus = (v: unknown): v is Status => v === 'open' || v === 'solved' || v === 'failed';

/** Distinct species ids, at most `max`. */
const ids = (v: unknown, max: number): number[] | null =>
  Array.isArray(v) && v.length <= max && v.every(isId) && new Set(v).size === v.length
    ? [...v]
    : null;

/** A guessing puzzle is solved exactly when its answer was guessed, and then it was last. */
const guessesFit = (guesses: readonly number[], answer: number, status: Status): boolean =>
  status === 'solved' ? guesses.at(-1) === answer : !guesses.includes(answer);

function dossier(v: unknown): DossierState | null {
  if (!isRecord(v)) return null;
  const { answer, textLang, hints, status } = v;
  const guesses = ids(v['guesses'], DOSSIER_GUESSES);
  if (!isId(answer) || !guesses || !isStatus(status)) return null;
  if ((textLang !== 'en' && textLang !== 'de') || !isInt(hints, 0, MAX_HINTS)) return null;
  if (!guessesFit(guesses, answer, status)) return null;
  if (status === 'open' && guesses.length >= DOSSIER_GUESSES) return null;
  return { answer, textLang, hints, guesses, status };
}

function cry(v: unknown): CryState | null {
  if (!isRecord(v)) return null;
  const { answer, mode, status } = v;
  const guesses = ids(v['guesses'], CRY_GUESSES);
  if (!isId(answer) || !guesses || !isStatus(status)) return null;
  if ((mode !== 'audio' && mode !== 'card') || !guessesFit(guesses, answer, status)) return null;
  return { answer, guesses, mode, status };
}

const samePieces = (a: readonly number[], b: readonly number[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

function lineup(v: unknown): LineupState | null {
  if (!isRecord(v)) return null;
  const { key, checks, status } = v;
  const set = ids(v['ids'], LINEUP_SIZE);
  const order = ids(v['order'], LINEUP_SIZE);
  const first = v['first'] === null ? null : ids(v['first'], LINEUP_SIZE);
  if (!set || set.length !== LINEUP_SIZE || !order || !samePieces(set, order)) return null;
  if (v['first'] !== null && (!first || !samePieces(set, first))) return null;
  if ((key !== 'h' && key !== 'w') || (checks !== 0 && checks !== 1 && checks !== 2)) return null;
  if (!isStatus(status) || (checks === 0) !== (first === null)) return null;
  if ((status === 'open' && checks === 2) || (status === 'solved' && checks === 0)) return null;
  return { key, ids: set, order, first, checks, status };
}

function bridge(v: unknown): BridgeState | null {
  if (!isRecord(v)) return null;
  const { start, goal, undos, status } = v;
  const path = ids(v['path'], MAX_LINKS + 1);
  if (!isId(start) || !isId(goal) || start === goal || !path || path[0] !== start) return null;
  if (!isInt(undos, 0, Number.MAX_SAFE_INTEGER) || !isStatus(status)) return null;
  if (status === 'solved' ? path.at(-1) !== goal : path.includes(goal)) return null;
  return { start, goal, path, undos, status };
}

export function parseDaybookState(raw: unknown): DaybookState | null {
  if (!isRecord(raw)) return null;
  const { gen, rev, date, step, screen } = raw;
  if (gen !== 1 || !isInt(rev, 0, Number.MAX_SAFE_INTEGER)) return null;
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (step !== 0 && step !== 1 && step !== 2 && step !== 3) return null;
  if (screen !== 'solve' && screen !== 'solved' && screen !== 'result') return null;
  const parts = {
    dossier: dossier(raw['dossier']),
    cry: cry(raw['cry']),
    lineup: lineup(raw['lineup']),
    bridge: bridge(raw['bridge']),
  };
  if (!parts.dossier || !parts.cry || !parts.lineup || !parts.bridge) return null;
  // Puzzles before the current one are closed, later ones untouched.
  const fits = PUZZLES.every((kind, i) => {
    const open = parts[kind]!.status === 'open';
    return i === step ? open === (screen === 'solve') : open === i > step;
  });
  if (!fits || (screen === 'result' && step !== 3)) return null;
  return { gen, rev, date, step, screen, ...parts } as DaybookState;
}
