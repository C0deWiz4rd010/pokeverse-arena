/**
 * What a team lacks and which single Pokémon would help. Pure and deterministic. Suggestions are
 * judged by typing alone: own-type attacks, no ability (there is no ability data for the pool).
 */
import type { Trait } from '../../core/api/trait-index';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import {
  analyzeRatedTeam,
  rateTeam,
  teamCoverage,
  type RatedMember,
  type TeamRating,
} from './team-rating';

const TEAM_SIZE = 6;
const STATS_SPEED = 5;
/** Below this base Speed for everyone, nobody in the team counts as fast. */
export const FAST_SPEED = 90;
/** A suggestion meant to make the team faster needs at least this much. */
const SUGGEST_SPEED = 100;

export interface DoctorMember extends RatedMember {
  readonly uid: string;
  readonly speciesId: number;
  /** hp, atk, def, spa, spd, spe. */
  readonly stats: readonly number[];
}

export interface Candidate {
  readonly id: number;
  readonly speciesId: number;
  readonly slug: string;
  readonly types: readonly PokemonType[];
  readonly stats: readonly number[];
}

export type Finding =
  | {
      readonly kind: 'shared-weakness';
      readonly type: PokemonType;
      readonly uids: readonly string[];
      /** Whether anyone in the team resists it. */
      readonly resisted: boolean;
    }
  | { readonly kind: 'coverage-gap'; readonly types: readonly PokemonType[] }
  | { readonly kind: 'no-fast'; readonly best: number };

export interface Change {
  readonly before: TeamRating;
  readonly after: TeamRating;
  readonly weaknessBefore: Readonly<Record<PokemonType, number>>;
  readonly weaknessAfter: Readonly<Record<PokemonType, number>>;
  readonly newResists: readonly PokemonType[];
  readonly newHits: readonly PokemonType[];
  readonly newSharedWeak: readonly PokemonType[];
  /** Weaknesses the team already shared that one more member now has. */
  readonly worseSharedWeak: readonly PokemonType[];
  readonly lostHits: readonly PokemonType[];
  readonly lostResists: readonly PokemonType[];
}

export interface Suggestion {
  readonly candidate: Candidate;
  /** The member it takes the place of; null = it joins a free slot. */
  readonly replaces: string | null;
  readonly fixes: readonly Finding[];
  readonly change: Change;
  readonly gain: number;
}

export interface PoolOptions {
  /** Only these dex numbers; null = every species. */
  readonly caught: ReadonlySet<number> | null;
  readonly evolvedOnly: boolean;
  readonly legendary: boolean;
}

/** The species that may be suggested, from the trait index. */
export function buildPool(traits: readonly Trait[], options: PoolOptions): Candidate[] {
  const evolves = new Set(traits.map((t) => t.evolvesFrom));
  return traits
    .filter(
      (t) =>
        (!options.caught || options.caught.has(t.id)) &&
        (!options.evolvedOnly || !evolves.has(t.id)) &&
        (options.legendary || (!t.legendary && !t.mythical)),
    )
    .map((t) => ({ id: t.id, speciesId: t.id, slug: t.name, types: t.types, stats: t.stats }));
}

/** Shared weaknesses (unanswered and worst first), then coverage gaps, then speed. */
export function diagnose(team: readonly DoctorMember[]): Finding[] {
  if (!team.length) return [];
  const { weaknesses, resistances } = analyzeRatedTeam(team);
  const findings: Finding[] = POKEMON_TYPES.filter((type) => weaknesses[type] >= 2)
    .map((type) => ({
      kind: 'shared-weakness' as const,
      type,
      uids: team.filter((m) => weakTo(m, type)).map((m) => m.uid),
      resisted: resistances[type] > 0,
    }))
    .sort((a, b) => Number(a.resisted) - Number(b.resisted) || b.uids.length - a.uids.length);
  const gaps = teamCoverage(team).gaps;
  if (gaps.length) findings.push({ kind: 'coverage-gap', types: gaps });
  // Two Pokémon are too few to call a team slow.
  const best = Math.max(...team.map((m) => m.stats[STATS_SPEED] ?? 0));
  if (team.length >= 3 && best < FAST_SPEED) findings.push({ kind: 'no-fast', best });
  return findings;
}

function weakTo(member: RatedMember, type: PokemonType): boolean {
  // The same immunity rule as the rating: ask it about this one member.
  return analyzeRatedTeam([member]).weaknesses[type] > 0;
}

/**
 * The rating's own score only asks whether anyone resists or covers a type; here every further
 * member sharing a weakness costs, twice as much when nobody resists it.
 */
export function teamValue(team: readonly RatedMember[]): number {
  if (!team.length) return 0;
  const rating = rateTeam(team);
  const stacked = rating.stackedWeaknesses.reduce(
    (sum, s) => sum + (s.count - 1) * (s.covered ? 1 : 2),
    0,
  );
  return rating.offense + rating.defense - stacked;
}

const total = (c: Candidate) => c.stats.reduce((sum, n) => sum + n, 0);

/** One candidate per typing: the highest base total, then the lowest id. */
export function representatives(pool: readonly Candidate[]): Candidate[] {
  const best = new Map<string, Candidate>();
  for (const c of pool) {
    const key = [...c.types].sort().join('/');
    const held = best.get(key);
    if (!held || total(c) > total(held) || (total(c) === total(held) && c.id < held.id)) {
      best.set(key, c);
    }
  }
  return [...best.values()];
}

/** The findings a team of `next` no longer has, or has less of. */
function fixedBy(findings: readonly Finding[], next: readonly DoctorMember[]): Finding[] {
  const { weaknesses, resistances } = analyzeRatedTeam(next);
  const covered = new Set(teamCoverage(next).covered);
  return findings.filter((f) => {
    if (f.kind === 'shared-weakness') {
      return weaknesses[f.type] < f.uids.length || (!f.resisted && resistances[f.type] > 0);
    }
    if (f.kind === 'coverage-gap') return f.types.some((t) => covered.has(t));
    return next.some((m) => (m.stats[STATS_SPEED] ?? 0) >= FAST_SPEED);
  });
}

function changeOf(before: readonly DoctorMember[], after: readonly DoctorMember[]): Change {
  const old = analyzeRatedTeam(before);
  const now = analyzeRatedTeam(after);
  const oldHits = new Set(teamCoverage(before).covered);
  const newHits = new Set(teamCoverage(after).covered);
  const types = (keep: (t: PokemonType) => boolean) => POKEMON_TYPES.filter(keep);
  return {
    before: rateTeam(before),
    after: rateTeam(after),
    weaknessBefore: old.weaknesses,
    weaknessAfter: now.weaknesses,
    newResists: types((t) => !old.resistances[t] && now.resistances[t] > 0),
    lostResists: types((t) => old.resistances[t] > 0 && !now.resistances[t]),
    newHits: types((t) => !oldHits.has(t) && newHits.has(t)),
    lostHits: types((t) => oldHits.has(t) && !newHits.has(t)),
    newSharedWeak: types((t) => old.weaknesses[t] < 2 && now.weaknesses[t] >= 2),
    worseSharedWeak: types((t) => old.weaknesses[t] >= 2 && now.weaknesses[t] > old.weaknesses[t]),
  };
}

interface Option {
  readonly candidate: Candidate;
  readonly replaces: string | null;
  readonly fixes: readonly Finding[];
  readonly next: readonly DoctorMember[];
  readonly gain: number;
}

/**
 * Up to `limit` single joins (free slot) or swaps (full team) that make the team better and fix
 * something: the focused finding, or any. No species the team already has.
 */
export function suggest(
  team: readonly DoctorMember[],
  pool: readonly Candidate[],
  focus: Finding | null,
  limit = 3,
): Suggestion[] {
  const findings = diagnose(team);
  if (!findings.length) return [];
  const owned = new Set(team.map((m) => m.speciesId));
  const speed = focus?.kind === 'no-fast';
  const candidates = representatives(
    pool.filter(
      (c) => !owned.has(c.speciesId) && (!speed || (c.stats[STATS_SPEED] ?? 0) >= SUGGEST_SPEED),
    ),
  );
  const before = teamValue(team);
  const options: Option[] = [];
  for (const candidate of candidates) {
    const member: DoctorMember = {
      uid: `candidate-${candidate.id}`,
      speciesId: candidate.speciesId,
      name: candidate.slug,
      types: candidate.types,
      stats: candidate.stats,
    };
    const slots = team.length < TEAM_SIZE ? [null] : team.map((m) => m.uid);
    let best: Option | null = null;
    for (const replaces of slots) {
      const next = replaces
        ? team.map((m) => (m.uid === replaces ? member : m))
        : [...team, member];
      const fixes = fixedBy(findings, next);
      if (!fixes.length || (focus && !fixes.some((f) => sameFinding(f, focus)))) continue;
      const gain = teamValue(next) - before;
      // Speed does not count in the value, so a faster team only has to stay as good.
      if (gain < 0 || (gain === 0 && !speed)) continue;
      if (!best || gain > best.gain || (gain === best.gain && fixes.length > best.fixes.length)) {
        best = { candidate, replaces, fixes, next, gain };
      }
    }
    if (best) options.push(best);
  }
  options.sort(
    (a, b) =>
      b.gain - a.gain ||
      b.fixes.length - a.fixes.length ||
      total(b.candidate) - total(a.candidate) ||
      a.candidate.id - b.candidate.id,
  );
  return spread(options, limit).map(({ candidate, replaces, fixes, next, gain }) => ({
    candidate,
    replaces,
    fixes,
    gain,
    change: changeOf(team, next),
  }));
}

/** The best options; among equally good ones, prefer to replace different members. */
function spread(sorted: readonly Option[], limit: number): Option[] {
  const rest = [...sorted];
  const picked: Option[] = [];
  const used = new Set<string | null>();
  while (rest.length && picked.length < limit) {
    const other = rest.findIndex((o) => o.gain === rest[0]!.gain && !used.has(o.replaces));
    const [next] = rest.splice(Math.max(0, other), 1);
    picked.push(next!);
    used.add(next!.replaces);
  }
  return picked;
}

export function sameFinding(a: Finding, b: Finding): boolean {
  return a.kind === b.kind && (a.kind !== 'shared-weakness' || a.type === (b as typeof a).type);
}
