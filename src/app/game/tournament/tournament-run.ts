/**
 * Resume support for tournament runs: a JSON-safe snapshot of the whole run (field, bracket
 * or league season, Survival carry, champion call, run salt) and a defensive parser, since it
 * comes back from storage. Written at every match boundary like the Spire/Odyssey snapshots.
 *
 * A match the player started but never finished is kept as `inProgress`; the service settles
 * it as a loss on the next visit, so leaving a match is never a free retry.
 */
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';
import { isBattlerLike } from '../run/run-snapshot';
import type { BracketFormat } from './format';
import type { LeagueState } from './league';
import { TOURNAMENT_MODES, type ModeId } from './modes';
import type { Fixture } from './round-robin';
import type { Standing } from './standings';
import { ROUND_ORDER, ROUND_SIZE, type Bracket, type BracketMatch, type Trainer } from './types';

/** The run's champion call. */
export interface TournamentPick {
  readonly trainerId: string;
  readonly name: string;
  readonly avatar: string;
  readonly mult: number;
  readonly payout: number;
}

export interface TournamentRunSnapshot {
  readonly modeId: ModeId;
  readonly format: BracketFormat;
  readonly monoType: PokemonType | null;
  /** Per-run salt for simulation, weather and match seeds. */
  readonly runSalt: string;
  readonly field: Trainer[];
  readonly bracket: Bracket | null;
  readonly league: LeagueState | null;
  readonly carry: Record<string, number[]>;
  readonly pick: TournamentPick | null;
  readonly pickLocked: boolean;
  /** Id of the player match that was started but not finished (settled as a loss). */
  readonly inProgress: string | null;
  /** Attempts per match id (seeds per attempt). */
  readonly attempts: Record<string, number>;
}

const FORMATS: readonly BracketFormat[] = ['single-elim', 'round-robin', 'swiss'];
const MAX_FIELD = 32;

const isRecord = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === 'object' && !Array.isArray(x);
const isCount = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0;
const isHpList = (x: unknown): x is number[] =>
  Array.isArray(x) && x.every((h) => typeof h === 'number' && Number.isFinite(h) && h >= 0);

function parseTrainer(x: unknown): Trainer | null {
  if (!isRecord(x)) return null;
  const { id, name, title, avatar, team } = x;
  if (typeof id !== 'string' || typeof name !== 'string') return null;
  if (!Array.isArray(team) || team.length === 0 || !team.every(isBattlerLike)) return null;
  return {
    id,
    name,
    title: typeof title === 'string' ? title : '',
    avatar: typeof avatar === 'string' ? avatar : '',
    team,
    ...(x['isPlayer'] === true ? { isPlayer: true } : {}),
    ...(x['isRival'] === true ? { isRival: true } : {}),
    ...(isCount(x['seed']) && x['seed'] > 0 ? { seed: x['seed'] } : {}),
  };
}

/** Re-link a stored trainer to the field's copy (by id), or null for an empty slot. */
function linkTrainer(x: unknown, byId: ReadonlyMap<string, Trainer>): Trainer | null | undefined {
  if (x === null) return null;
  if (!isRecord(x) || typeof x['id'] !== 'string') return undefined;
  return byId.get(x['id']);
}

function parseBracket(x: unknown, byId: ReadonlyMap<string, Trainer>): Bracket | null {
  if (!isRecord(x)) return null;
  const stored: unknown = x['rounds'];
  if (!isRecord(stored)) return null;
  const rounds = {} as Record<(typeof ROUND_ORDER)[number], BracketMatch[]>;
  for (const r of ROUND_ORDER) {
    const list: unknown = stored[r];
    if (!Array.isArray(list) || list.length !== ROUND_SIZE[r]) return null;
    const matches: BracketMatch[] = [];
    for (const [slot, m] of (list as unknown[]).entries()) {
      if (!isRecord(m)) return null;
      const a = linkTrainer(m['a'], byId);
      const b = linkTrainer(m['b'], byId);
      if (a === undefined || b === undefined) return null;
      const winner = m['winner'] === 0 || m['winner'] === 1 ? m['winner'] : null;
      const played = m['played'] === true;
      matches.push({ id: `${r}-${slot}`, round: r, slot, a, b, winner, played });
    }
    rounds[r] = matches;
  }
  const champion = linkTrainer(x['champion'] ?? null, byId);
  if (champion === undefined) return null;
  return { rounds, champion };
}

function parseFixtures(x: unknown, known: ReadonlySet<string>): Fixture[] | null {
  if (!Array.isArray(x)) return null;
  const out: Fixture[] = [];
  for (const f of x) {
    if (!isRecord(f) || typeof f['aId'] !== 'string' || typeof f['bId'] !== 'string') return null;
    if (!known.has(f['aId']) || !known.has(f['bId'])) return null;
    out.push({ aId: f['aId'], bId: f['bId'] });
  }
  return out;
}

function parseStanding(x: unknown, known: ReadonlySet<string>): Standing | null {
  if (!isRecord(x) || typeof x['trainerId'] !== 'string' || !known.has(x['trainerId'])) return null;
  const nums = ['played', 'wins', 'losses', 'koFor', 'koAgainst'] as const;
  if (!nums.every((k) => isCount(x[k]))) return null;
  const opponents = Array.isArray(x['opponents'])
    ? (x['opponents'] as unknown[]).filter(
        (o): o is string => typeof o === 'string' && known.has(o),
      )
    : [];
  return {
    trainerId: x['trainerId'],
    name: typeof x['name'] === 'string' ? x['name'] : '',
    avatar: typeof x['avatar'] === 'string' ? x['avatar'] : '',
    played: x['played'] as number,
    wins: x['wins'] as number,
    losses: x['losses'] as number,
    koFor: x['koFor'] as number,
    koAgainst: x['koAgainst'] as number,
    isPlayer: x['isPlayer'] === true,
    opponents,
  };
}

function parseCarry(x: unknown, known: ReadonlySet<string>): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  if (!isRecord(x)) return out;
  for (const [id, hp] of Object.entries(x)) if (known.has(id) && isHpList(hp)) out[id] = hp;
  return out;
}

function parseLeague(x: unknown, known: ReadonlySet<string>): LeagueState | null {
  if (!isRecord(x)) return null;
  const fixtures = parseFixtures(x['fixtures'], known);
  if (!fixtures || !Array.isArray(x['standings'])) return null;
  const standings = (x['standings'] as unknown[]).map((s) => parseStanding(s, known));
  if (standings.some((s) => !s)) return null;
  const rounds = Array.isArray(x['fixtureRounds']) ? (x['fixtureRounds'] as unknown[]) : [];
  return {
    standings: standings as Standing[],
    fixtures,
    fixtureRounds: fixtures.map((_, i) => {
      const r = rounds[i];
      return isCount(r) ? r : 0;
    }),
    cursor: isCount(x['cursor']) ? Math.min(x['cursor'], fixtures.length) : 0,
    played: Array.isArray(x['played'])
      ? (x['played'] as unknown[]).filter((k): k is string => typeof k === 'string')
      : [],
    swissRound: isCount(x['swissRound']) && x['swissRound'] >= 1 ? x['swissRound'] : 1,
    pending: null,
    carry: parseCarry(x['carry'], known),
  };
}

function parsePick(x: unknown, known: ReadonlySet<string>): TournamentPick | null {
  if (!isRecord(x)) return null;
  const { trainerId, name, avatar, mult, payout } = x;
  if (typeof trainerId !== 'string' || !known.has(trainerId)) return null;
  if (!isCount(mult) || !isCount(payout)) return null;
  return {
    trainerId,
    name: typeof name === 'string' ? name : '',
    avatar: typeof avatar === 'string' ? avatar : '',
    mult,
    payout,
  };
}

/** Validate a stored tournament run; null when it is unusable (it is then discarded). */
export function parseTournamentRun(raw: unknown): TournamentRunSnapshot | null {
  if (!isRecord(raw)) return null;
  const modeId = raw['modeId'];
  const format = raw['format'];
  if (!TOURNAMENT_MODES.some((m) => m.id === modeId)) return null;
  if (!FORMATS.includes(format as BracketFormat)) return null;
  const rawField: unknown = raw['field'];
  if (!Array.isArray(rawField) || rawField.length < 2 || rawField.length > MAX_FIELD) return null;
  const field = (rawField as unknown[]).map(parseTrainer);
  if (field.some((t) => !t)) return null;
  const trainers = field as Trainer[];
  if (trainers.filter((t) => t.isPlayer).length !== 1) return null;
  const byId = new Map(trainers.map((t) => [t.id, t]));
  if (byId.size !== trainers.length) return null;
  const known = new Set(byId.keys());

  let bracket: Bracket | null = null;
  let league: LeagueState | null = null;
  if (format === 'single-elim') {
    bracket = parseBracket(raw['bracket'], byId);
    if (!bracket) return null;
  } else {
    league = parseLeague(raw['league'], known);
    if (!league) return null;
  }
  const rawType = raw['monoType'];
  const monoType = typeof rawType === 'string' && isPokemonType(rawType) ? rawType : null;
  const attempts: Record<string, number> = {};
  if (isRecord(raw['attempts'])) {
    for (const [id, n] of Object.entries(raw['attempts'])) if (isCount(n)) attempts[id] = n;
  }
  return {
    modeId: modeId as ModeId,
    format: format as BracketFormat,
    monoType,
    runSalt: typeof raw['runSalt'] === 'string' ? raw['runSalt'] : '',
    field: trainers,
    bracket,
    league,
    carry: parseCarry(raw['carry'], known),
    pick: parsePick(raw['pick'], known),
    pickLocked: raw['pickLocked'] === true,
    inProgress: typeof raw['inProgress'] === 'string' ? raw['inProgress'] : null,
    attempts,
  };
}
