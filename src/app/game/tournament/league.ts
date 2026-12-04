/**
 * Round-robin / Swiss league run. Plain state machine: CPU fixtures resolve automatically
 * until the player's next match, which is exposed as {@link League.match}.
 *
 * The league honours the mode rules exactly like the knockout bracket: Inverse/Weather rules
 * for every fixture (the player's included), Boss Ascent scaling by matchday, Survival HP
 * carry (a winner keeps its damage, a beaten team regroups at full HP) — and its whole state
 * can be snapshotted with {@link League.toState} and restored for run resume.
 */
import { attemptSeed } from '../../core/utils/rng';
import type { BracketFormat } from './format';
import { leagueRoundId, rulesForMode, saltedKey, teamForRound } from './match-runner';
import type { TournamentMode } from './modes';
import {
  pairKey,
  roundRobinSchedule,
  swissPairings,
  swissRounds,
  type Fixture,
} from './round-robin';
import { simulateMatch } from './simulate';
import { applyMatch, initStandings, rankStandings, type Standing } from './standings';
import { teamStrength } from './trainers';
import type { PlayerMatchSetup, RoundId, Trainer } from './types';

export type LeagueFormat = Exclude<BracketFormat, 'single-elim'>;

/** Final result of a league, reported once. */
export interface LeagueFinish {
  readonly ranked: Standing[];
  readonly champion: Trainer | null;
  /** 1-based placement of the player (0 when they are not listed). */
  readonly placement: number;
  readonly field: number;
}

/** Everything needed to rebuild a league mid-season (JSON-safe). */
export interface LeagueState {
  readonly standings: Standing[];
  readonly fixtures: Fixture[];
  /** 0-based matchday of every fixture in `fixtures`. */
  readonly fixtureRounds: number[];
  readonly cursor: number;
  readonly played: string[];
  readonly swissRound: number;
  readonly pending: { readonly fixture: Fixture; readonly playerIsA: boolean } | null;
  /** Survival HP carry: trainer id → remaining HP per team member. */
  readonly carry: Record<string, number[]>;
}

export class League {
  standings: Standing[];
  /** The player's pending interactive match, or null. */
  match: PlayerMatchSetup | null = null;

  private readonly byId: Map<string, Trainer>;
  private fixtures: Fixture[];
  private fixtureRounds: number[];
  private cursor = 0;
  private readonly played = new Set<string>();
  private swissRound = 1;
  private readonly swissTotal: number;
  private readonly totalRounds: number;
  private readonly seedOrder: string[];
  private readonly carry = new Map<string, number[]>();
  private pending: { fixture: Fixture; playerIsA: boolean } | null = null;

  constructor(
    private readonly format: LeagueFormat,
    trainers: readonly Trainer[],
    private readonly teamSize: number,
    private readonly mode: TournamentMode | null,
    private readonly runSalt = '',
    state?: LeagueState,
  ) {
    const ids = trainers.map((t) => t.id);
    this.byId = new Map(trainers.map((t) => [t.id, t]));
    this.seedOrder = [...trainers]
      .sort((a, b) => teamStrength(b) - teamStrength(a))
      .map((t) => t.id);
    this.swissTotal = format === 'swiss' ? swissRounds(ids.length) : 0;
    if (format === 'round-robin') {
      const rounds = roundRobinSchedule(ids);
      this.totalRounds = rounds.length;
      this.fixtures = rounds.flat();
      this.fixtureRounds = rounds.flatMap((r, i) => r.map(() => i));
    } else {
      this.totalRounds = this.swissTotal;
      this.fixtures = [];
      this.fixtureRounds = [];
    }
    this.standings = initStandings(trainers);
    if (state) {
      this.restore(state);
    } else if (format === 'swiss') {
      this.fixtures = swissPairings(this.standings, new Set(), this.seedOrder);
      this.fixtureRounds = this.fixtures.map(() => 0);
    }
  }

  /** A JSON-safe snapshot of the season so far. */
  toState(): LeagueState {
    return {
      standings: this.standings,
      fixtures: this.fixtures,
      fixtureRounds: this.fixtureRounds,
      cursor: this.cursor,
      played: [...this.played],
      swissRound: this.swissRound,
      pending: this.pending,
      carry: Object.fromEntries(this.carry),
    };
  }

  /** Resolve CPU fixtures until the player's next match, or finish the league. */
  advance(): LeagueFinish | null {
    let guard = 0;
    while (this.cursor < this.fixtures.length && guard++ < 256) {
      const fx = this.fixtures[this.cursor]!;
      const a = this.byId.get(fx.aId)!;
      const b = this.byId.get(fx.bId)!;
      if (a.isPlayer || b.isPlayer) {
        this.expose(fx, a, b);
        return null;
      }
      const round = this.roundOf(this.cursor);
      const hpCarry = !!this.mode?.hpCarry;
      const res = simulateMatch(
        teamForRound(this.mode, a, round),
        teamForRound(this.mode, b, round),
        attemptSeed(`lg-${this.format}-${fx.aId}-${fx.bId}`, 0, this.runSalt),
        {
          rules: rulesForMode(this.mode, this.ruleKey(fx)),
          startHpA: hpCarry ? this.carry.get(a.id) : undefined,
          startHpB: hpCarry ? this.carry.get(b.id) : undefined,
        },
      );
      if (hpCarry) this.carryAfter(fx, res.winner, res.hpA, res.hpB);
      this.record(fx, res.winner, res.survivorsA, res.survivorsB);
      this.cursor++;
    }
    // Round exhausted: Swiss may have more rounds.
    if (this.format === 'swiss' && this.swissRound < this.swissTotal) {
      this.swissRound++;
      this.fixtures = swissPairings(this.standings, this.played, this.seedOrder);
      this.fixtureRounds = this.fixtures.map(() => this.swissRound - 1);
      this.cursor = 0;
      return this.advance();
    }
    return this.finish();
  }

  /**
   * Record the player's result for the pending fixture, then resolve onward. `foeFinalHp`
   * gives the real KO count on the foe's side (without it a win counts as a clean sweep and
   * a loss as one surviving foe). Returns null when no match was pending.
   */
  recordPlayerOutcome(
    playerWon: boolean,
    playerFinalHp?: number[],
    foeFinalHp?: number[],
  ): { foeIsRival: boolean; finish: LeagueFinish | null } | null {
    if (!this.pending) return null;
    const { fixture, playerIsA } = this.pending;
    const foe = this.byId.get(playerIsA ? fixture.bId : fixture.aId);
    const playerSurv = (playerFinalHp ?? []).filter((h) => h > 0).length;
    const foeSurv = foeFinalHp ? foeFinalHp.filter((h) => h > 0).length : playerWon ? 0 : 1;
    const aSurv = playerIsA ? playerSurv : foeSurv;
    const bSurv = playerIsA ? foeSurv : playerSurv;
    const winner: 0 | 1 = playerIsA === playerWon ? 0 : 1;
    if (this.mode?.hpCarry) {
      const hpA = (playerIsA ? playerFinalHp : foeFinalHp) ?? [];
      const hpB = (playerIsA ? foeFinalHp : playerFinalHp) ?? [];
      this.carryAfter(fixture, winner, hpA, hpB);
    }
    this.record(fixture, winner, aSurv, bSurv);
    this.pending = null;
    this.cursor++;
    this.match = null;
    return { foeIsRival: !!foe?.isRival, finish: this.advance() };
  }

  private restore(state: LeagueState): void {
    const known = new Set(this.byId.keys());
    const byId = new Map(state.standings.map((s) => [s.trainerId, s]));
    // Keep the row order of the fresh table; take the saved numbers for every known trainer.
    this.standings = this.standings.map((s) => byId.get(s.trainerId) ?? s);
    const valid = (f: Fixture) => known.has(f.aId) && known.has(f.bId);
    this.fixtures = state.fixtures.filter(valid);
    this.fixtureRounds = this.fixtures.map((_, i) => state.fixtureRounds[i] ?? 0);
    this.cursor = Math.min(Math.max(0, state.cursor), this.fixtures.length);
    for (const key of state.played) this.played.add(key);
    this.swissRound = Math.max(1, state.swissRound);
    for (const [id, hp] of Object.entries(state.carry)) {
      if (known.has(id)) this.carry.set(id, hp);
    }
    this.pending = null;
  }

  /** Survival: the winner keeps its damage, the beaten side regroups at full HP. */
  private carryAfter(fx: Fixture, winner: 0 | 1, hpA: number[], hpB: number[]): void {
    const winnerId = winner === 0 ? fx.aId : fx.bId;
    const loserId = winner === 0 ? fx.bId : fx.aId;
    const hp = winner === 0 ? hpA : hpB;
    if (hp.some((h) => h > 0)) this.carry.set(winnerId, hp.slice());
    else this.carry.delete(winnerId);
    this.carry.delete(loserId);
  }

  private roundOf(index: number): RoundId {
    return leagueRoundId(this.fixtureRounds[index] ?? 0, this.totalRounds);
  }

  private ruleKey(fx: Fixture): string {
    return saltedKey(`${fx.aId}-${fx.bId}`, this.runSalt);
  }

  private expose(fx: Fixture, a: Trainer, b: Trainer): void {
    const playerIsA = !!a.isPlayer;
    const player = playerIsA ? a : b;
    const foe = playerIsA ? b : a;
    const round = this.roundOf(this.cursor);
    const hpCarry = !!this.mode?.hpCarry;
    this.pending = { fixture: fx, playerIsA };
    this.match = {
      match: {
        id: `lg-${fx.aId}-${fx.bId}`,
        round: 'final',
        slot: 0,
        a: player,
        b: foe,
        winner: null,
        played: false,
      },
      round: 'final',
      player,
      foe,
      playerTeam: player.team,
      foeTeam: teamForRound(this.mode, foe, round),
      rules: rulesForMode(this.mode, this.ruleKey(fx)),
      playerStartHp: hpCarry ? this.carry.get(player.id) : undefined,
      foeStartHp: hpCarry ? this.carry.get(foe.id) : undefined,
      aiTier: 'strong',
    };
  }

  private record(fx: Fixture, winner: 0 | 1, survivorsA: number, survivorsB: number): void {
    this.standings = applyMatch(
      this.standings,
      fx.aId,
      fx.bId,
      { winner, survivorsA, survivorsB },
      this.teamSize,
    );
    this.played.add(pairKey(fx.aId, fx.bId));
  }

  private finish(): LeagueFinish {
    const ranked = rankStandings(this.standings);
    const championId = ranked[0]?.trainerId;
    const champion = championId ? (this.byId.get(championId) ?? null) : null;
    this.match = null;
    return {
      ranked,
      champion,
      placement: ranked.findIndex((s) => s.isPlayer) + 1,
      field: ranked.length,
    };
  }
}
