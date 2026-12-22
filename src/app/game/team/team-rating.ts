import {
  POKEMON_TYPES,
  defensiveProfile,
  offensiveCoverage,
  type OffensiveCoverage,
  type PokemonType,
  type TeamMemberTyping,
  type TeamTypeAnalysis,
} from '../../core/utils/type-chart';
import { titleCase } from '../../core/ui/format';
import { tr, type I18nText } from '../../core/i18n/i18n-params';

/**
 * A member as the rating sees it: its typing plus, when known, the types of its chosen
 * damaging moves and its ability.
 */
export interface RatedMember extends TeamMemberTyping {
  /** Types of the member's damaging moves; omitted or empty = its STAB (own) types. */
  readonly attackTypes?: readonly PokemonType[];
  /** Ability slug; immunity abilities (Levitate, Flash Fire …) count as resistances. */
  readonly ability?: string;
}

/** Abilities that make the holder immune to an attacking type. */
export const IMMUNITY_ABILITIES: Readonly<Record<string, readonly PokemonType[]>> = {
  levitate: ['ground'],
  'earth-eater': ['ground'],
  'flash-fire': ['fire'],
  'well-baked-body': ['fire'],
  'water-absorb': ['water'],
  'storm-drain': ['water'],
  'dry-skin': ['water'],
  'volt-absorb': ['electric'],
  'lightning-rod': ['electric'],
  'motor-drive': ['electric'],
  'sap-sipper': ['grass'],
};

/** The attacking types a member brings: its damaging moves, or its STAB when none are known. */
export function attackTypesOf(member: RatedMember): readonly PokemonType[] {
  return member.attackTypes?.length ? member.attackTypes : member.types;
}

/**
 * Which defending types the team can hit super-effectively — the one gap logic shared by the
 * rating, the Team Builder coverage panel and the Type Lab.
 */
export function teamCoverage(team: readonly RatedMember[]): OffensiveCoverage {
  return offensiveCoverage(team.map((m) => ({ name: m.name, types: attackTypesOf(m) })));
}

/** Shared weaknesses / resistances of the team, counting immunity abilities. */
export function analyzeRatedTeam(team: readonly RatedMember[]): TeamTypeAnalysis {
  const weaknesses = {} as Record<PokemonType, number>;
  const resistances = {} as Record<PokemonType, number>;
  for (const attacker of POKEMON_TYPES) {
    weaknesses[attacker] = 0;
    resistances[attacker] = 0;
  }
  for (const member of team) {
    const profile = defensiveProfile(member.types);
    const immune = IMMUNITY_ABILITIES[member.ability ?? ''] ?? [];
    for (const attacker of POKEMON_TYPES) {
      const mult = immune.includes(attacker) ? 0 : profile[attacker];
      if (mult > 1) weaknesses[attacker]++;
      else if (mult < 1) resistances[attacker]++;
    }
  }
  const uncovered = POKEMON_TYPES.filter(
    (attacker) => weaknesses[attacker] > 0 && resistances[attacker] === 0,
  );
  return { weaknesses, resistances, uncovered };
}

export interface StackedWeakness {
  readonly type: PokemonType;
  /** How many team members are weak to this attacking type. */
  readonly count: number;
  /** Whether anyone resists it (a stacked weakness with no answer is dangerous). */
  readonly covered: boolean;
}

export interface TeamRating {
  /** Overall power score, 0–100. */
  readonly score: number;
  /** Letter grade derived from the score (S / A / B / C / D). */
  readonly grade: 'S' | 'A' | 'B' | 'C' | 'D';
  /** Defending types at least one member can hit super-effectively (of 18). */
  readonly offense: number;
  /** Attacking types resisted by at least one member (of 18). */
  readonly defense: number;
  /** Short qualitative verdict. */
  readonly verdict: string;
  /** Attacking types two or more members share a weakness to. */
  readonly stackedWeaknesses: StackedWeakness[];
  /** Defending types the team has no super-effective answer to. */
  readonly coverageGaps: PokemonType[];
  /** Concrete, actionable improvement tips (English template + slots, see {@link tr}). */
  readonly suggestions: I18nText[];
}

const TOTAL_TYPES = POKEMON_TYPES.length; // 18

/**
 * Rates a roster on offensive coverage and defensive resilience using the static
 * type chart, then surfaces *why* — stacked shared weaknesses, offensive blind
 * spots and concrete suggestions. Chosen moves and immunity abilities count when given.
 * Deterministic and network-free.
 */
export function rateTeam(team: readonly RatedMember[]): TeamRating {
  if (!team.length) {
    return {
      score: 0,
      grade: 'D',
      offense: 0,
      defense: 0,
      verdict: 'Add Pokémon to rate your squad.',
      stackedWeaknesses: [],
      coverageGaps: [],
      suggestions: [tr('Add Pokémon to build a rating.')],
    };
  }

  const coverage = teamCoverage(team);
  const offense = coverage.covered.length;

  const { weaknesses, resistances } = analyzeRatedTeam(team);
  const defense = POKEMON_TYPES.filter((atk) => resistances[atk] > 0).length;

  const stackedWeaknesses: StackedWeakness[] = POKEMON_TYPES.filter((atk) => weaknesses[atk] >= 2)
    .map((type) => ({ type, count: weaknesses[type], covered: resistances[type] > 0 }))
    .sort((a, b) => b.count - a.count);

  const coverageGaps = coverage.gaps;

  const score = Math.round(((offense / TOTAL_TYPES) * 0.5 + (defense / TOTAL_TYPES) * 0.5) * 100);
  const grade: TeamRating['grade'] =
    score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 55 ? 'B' : score >= 40 ? 'C' : 'D';

  return {
    score,
    grade,
    offense,
    defense,
    verdict: verdictFor(offense, defense),
    stackedWeaknesses,
    coverageGaps,
    suggestions: buildSuggestions(offense, defense, stackedWeaknesses, coverageGaps),
  };
}

function buildSuggestions(
  offense: number,
  defense: number,
  stacked: StackedWeakness[],
  gaps: PokemonType[],
): I18nText[] {
  const tips: I18nText[] = [];
  const dangerous = stacked.filter((s) => !s.covered);
  if (dangerous.length) {
    const list = listOf(
      dangerous.slice(0, 3).map((s) => tr('{0} (×{1})', [typeName(s.type), s.count])),
    );
    tips.push(tr('Shared weakness with no resist: {0}. Add a Pokémon that resists it.', [list]));
  } else if (stacked.length) {
    tips.push(
      tr('Several members share a {0} weakness — keep a resist in the back.', [
        typeName(stacked[0]!.type),
      ]),
    );
  }
  if (gaps.length >= 3) {
    const list = listOf(gaps.slice(0, 3).map(typeName));
    tips.push(tr('No super-effective answer to {0}. Broaden your attacking types.', [list]));
  }
  if (offense < 9) tips.push(tr('Offensive coverage is thin — add a different STAB type.'));
  if (defense < 9) tips.push(tr('Few resistances — add a bulky, resistant typing.'));
  if (!tips.length) tips.push(tr('Balanced and resilient — a tournament-ready core.'));
  return tips;
}

/** A type's English name, marked so it is translated inside a sentence. */
function typeName(type: PokemonType): I18nText {
  return tr(titleCase(type));
}

/** "a, b, c" whose items are each translated. */
function listOf(items: readonly I18nText[]): I18nText {
  return tr(items.map((_, i) => `{${i}}`).join(', '), items);
}

function verdictFor(offense: number, defense: number): string {
  if (offense >= 13 && defense >= 13) return 'Elite balance — hits hard and holds the line.';
  if (offense - defense >= 4) return 'Offensively loaded — shore up your defensive gaps.';
  if (defense - offense >= 4) return 'Defensively solid — add more offensive coverage.';
  if (offense >= 10 && defense >= 10) return 'Well-rounded squad with room to refine.';
  return 'Unbalanced — broaden your typing for better coverage.';
}
