/**
 * Pre-match odds — a light, deterministic estimate of the player's win chance
 * against a foe team, shown before a tournament battle for tension. Pure and
 * framework-free so it stays unit-testable; this is flavour, not the battle sim.
 */
import type { Battler, BattleRules } from '../engine';
import { scoutMatchup } from './scouting';

/**
 * A single team's "power": the summed real stats of every member. Real stats are already
 * level-scaled (the battler factory derives them from base stats and level), so the level is
 * counted exactly once — a level-boosted rival or an Ascent foe reads stronger without being
 * double-weighted.
 */
export function teamPower(team: readonly Battler[]): number {
  if (!team.length) return 0;
  let total = 0;
  for (const m of team) total += Object.values(m.stats).reduce((a, b) => a + b, 0);
  return Math.round(total);
}

/** How strongly the type edge (−1…1) shifts the power ratio. */
const TYPE_EDGE_WEIGHT = 0.3;

/**
 * The type edge from the player's point of view in −1…1: the share of foes the player
 * threatens super-effectively minus the share of the player's team the foe threatens, read
 * with the match rules (Inverse Cup flips the chart, Weather Cup boosts one type).
 */
export function typeEdge(
  playerTeam: readonly Battler[],
  foeTeam: readonly Battler[],
  rules?: BattleRules,
): number {
  if (!playerTeam.length || !foeTeam.length) return 0;
  const scout = scoutMatchup(playerTeam, foeTeam, rules);
  return scout.advantage / foeTeam.length - scout.threat / playerTeam.length;
}

/**
 * The player's estimated win probability as a whole percentage (5–95, never a
 * certainty). Uses a logistic curve over the two teams' power ratio so small
 * edges stay close to a coin-flip and large edges approach — but never reach —
 * a lock. The type edge under the match rules nudges the ratio, so an Inverse Cup
 * matchup is not priced on the standard chart.
 */
export function winOdds(
  playerTeam: readonly Battler[],
  foeTeam: readonly Battler[],
  rules?: BattleRules,
): number {
  const p = teamPower(playerTeam);
  const f = teamPower(foeTeam);
  if (p <= 0 && f <= 0) return 50;
  // Logistic on the log-ratio keeps the curve symmetric and bounded.
  const ratio = ((p + 1) / (f + 1)) * (1 + TYPE_EDGE_WEIGHT * typeEdge(playerTeam, foeTeam, rules));
  const prob = 1 / (1 + Math.pow(Math.max(0.01, ratio), -1.6));
  return Math.max(5, Math.min(95, Math.round(prob * 100)));
}

/** The verdict label for a win chance (English source string; templates translate it). */
export function oddsVerdict(odds: number): string {
  if (odds >= 66) return 'Favoured';
  if (odds >= 55) return 'Slight edge';
  if (odds > 45) return 'Even match';
  if (odds > 34) return 'Underdog';
  return 'Long shot';
}

/** A three-step tier for colouring the odds bar. */
export type OddsTier = 'up' | 'even' | 'down';

export function oddsTier(odds: number): OddsTier {
  return odds >= 55 ? 'up' : odds > 45 ? 'even' : 'down';
}
