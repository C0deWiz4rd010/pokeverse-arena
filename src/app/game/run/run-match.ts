/**
 * Shared match plumbing for every mode that runs a single interactive fight outside a
 * bracket (Arena gyms, the Champion Gauntlet, Ascension Spire, Odyssey): the player's trainer
 * card, the placeholder bracket match, the full {@link PlayerMatchSetup} and the carried-HP
 * conversion in both directions. Pure; the services keep the signals.
 */
import type { AiTier, Battler, BattleRules, BossScriptId } from '../engine';
import {
  trainerAvatar,
  type BracketMatch,
  type PlayerMatchSetup,
  type Trainer,
} from '../tournament';

/** The player as a trainer (gold portrait for title fights and runs). */
export function playerTrainer(team: Battler[], champion = false, title = 'Challenger'): Trainer {
  return {
    id: 'player',
    name: 'You',
    title,
    avatar: trainerAvatar('Champion-Ace', champion),
    team,
    isPlayer: true,
  };
}

/** One-off match record for fights that are not part of a bracket. */
export function dummyMatch(id: string, player: Trainer, foe: Trainer): BracketMatch {
  return { id, round: 'final', slot: 0, a: player, b: foe, winner: null, played: false };
}

/** A CPU trainer for a run fight (portrait from the shared avatar helper). */
export function runFoe(name: string, title: string, team: Battler[], accent = false): Trainer {
  return { id: name, name, title, avatar: trainerAvatar(name, accent), team };
}

export interface RunMatchInput {
  readonly matchId: string;
  readonly player: Trainer;
  readonly foe: Trainer;
  readonly aiTier?: AiTier;
  readonly playerStartHp?: number[];
  readonly foeAce?: string;
  /** Battle seed of this attempt (`attemptSeed(matchId, attempt, runSalt)`). */
  readonly seed?: string;
  readonly rules?: BattleRules;
  readonly boss?: BossScriptId;
  readonly teraLocked?: boolean;
  readonly noSwitch?: boolean;
}

/** The full setup for a single run fight. */
export function runMatchSetup(input: RunMatchInput): PlayerMatchSetup {
  const { player, foe } = input;
  return {
    match: dummyMatch(input.matchId, player, foe),
    round: 'final',
    player,
    foe,
    playerTeam: player.team,
    foeTeam: foe.team,
    ...(input.aiTier ? { aiTier: input.aiTier } : {}),
    ...(input.playerStartHp ? { playerStartHp: input.playerStartHp } : {}),
    ...(input.foeAce ? { foeAce: input.foeAce } : {}),
    ...(input.seed ? { seed: input.seed } : {}),
    ...(input.rules ? { rules: input.rules } : {}),
    ...(input.boss ? { boss: input.boss } : {}),
    ...(input.teraLocked ? { teraLocked: true } : {}),
    ...(input.noSwitch ? { noSwitch: true } : {}),
  };
}

/**
 * Starting HP for a run fight from the carried fractions. A fainted member (fraction 0)
 * stays fainted — it starts at 0 HP and cannot be switched in — until a rest node, a heal
 * reward or a shop item revives it. A living member never rounds down to 0.
 */
export function startHpFor(team: readonly Battler[], hpFraction: readonly number[]): number[] {
  return team.map((m, i) => {
    const frac = Math.max(0, Math.min(1, hpFraction[i] ?? 1));
    return frac > 0 ? Math.max(1, Math.round(frac * m.stats.hp)) : 0;
  });
}

/**
 * Read a finished fight's HP back as fractions of each member's (boosted) max HP. Members
 * that did not take part (`fought` is shorter than the party, e.g. a recruit that joined
 * mid-fight) keep their previous fraction.
 */
export function readBackHp(
  fought: readonly Battler[],
  finalHp: readonly number[],
  previous: readonly number[],
  partySize = previous.length,
): number[] {
  return Array.from({ length: partySize }, (_, i) => {
    const m = fought[i];
    if (!m) return previous[i] ?? 1;
    return Math.max(0, Math.min(1, (finalHp[i] ?? 0) / m.stats.hp));
  });
}

/** Heal every member by `fraction` of max HP (fainted members are revived by it). */
export function healFractions(hpFraction: readonly number[], fraction: number): number[] {
  return hpFraction.map((f) => Math.min(1, f + Math.max(0, fraction)));
}
