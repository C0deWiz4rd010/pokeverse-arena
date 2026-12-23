import { Injectable, computed, inject, signal } from '@angular/core';
import { SaveService } from '../../core/storage/save.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { AttemptCounter, attemptSeed } from '../../core/utils/rng';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import type { Battler, BattleRules } from '../../game/engine';
import {
  League,
  rulesForMode,
  saltedKey,
  anyPlayerRemaining,
  bracketMatchSetup,
  buildBracket,
  eliminatedIds,
  modeById,
  parseTournamentRun,
  pickemMultiplier,
  pickemPayout,
  playerMatch,
  playerPlacement,
  rankStandings,
  reportResult,
  runAiMatches,
  seedTrainers,
  teamPower,
  teamStrength,
  makeTrainer,
  type Bracket,
  type BracketFormat,
  type LeagueFinish,
  type ModeId,
  type MatchOutcome,
  type PlayerMatchSetup,
  type Standing,
  type TournamentMode,
  type TournamentPick,
  type TournamentRunSnapshot,
  type Trainer,
} from '../../game/tournament';
import { TournamentRecords } from './tournament-records.service';
import { TournamentRoster } from './tournament-roster.service';

type Status = 'idle' | 'loading' | 'draft' | 'ready' | 'done';

const FIELD = 16;
/** Smaller field for round-robin so the league isn't dozens of matches. */
const LEAGUE_FIELD = 8;
/** Storage key of the resumable run snapshot. */
export const TOURNAMENT_RUN_KEY = 'tournaments:run';

/** Field size for a format (round robin plays a smaller league). */
export function fieldSizeFor(format: BracketFormat): number {
  return format === 'round-robin' ? LEAGUE_FIELD : FIELD;
}

/**
 * The tournament run: owns the signals the screens bind to and sequences the pure game
 * logic (`game/tournament`), the roster building ({@link TournamentRoster}) and the
 * persistent records ({@link TournamentRecords}).
 *
 * Runs are snapshotted at every match boundary (`tournaments:run`) and can be continued
 * after a reload. Starting a match marks it in progress; a match that is left unfinished —
 * by navigating away or reloading — is settled as a loss on the next visit, so there are no
 * free retries.
 */
@Injectable({ providedIn: 'root' })
export class TournamentService {
  private readonly roster = inject(TournamentRoster);
  private readonly records = inject(TournamentRecords);
  private readonly save = inject(SaveService);
  private readonly toast = inject(ToastService);

  readonly status = signal<Status>('idle');
  readonly error = signal<string | null>(null);
  readonly mode = signal<TournamentMode | null>(null);
  readonly bracket = signal<Bracket | null>(null);
  readonly draftPool = signal<Battler[]>([]);
  /** Type chosen for a Mono-Type Cup (so the UI can show it). */
  readonly monoType = signal<PokemonType | null>(null);

  /** Active bracket format. */
  readonly format = signal<BracketFormat>('single-elim');
  /** League standings (round-robin / swiss only). */
  readonly standings = signal<Standing[] | null>(null);
  /** Persisted tournament history. */
  readonly history = this.records.history;
  /** The record just logged for the current finished run (placement + prize). */
  readonly lastRun = this.records.lastRun;
  /** Your persistent rival (identity + head-to-head record; survives resets). */
  readonly rival = this.records.rival;
  /** Lifetime totals (never shrink, unlike the 30-entry history). */
  readonly lifetime = this.records.lifetime;
  /** Coins the best cup of the day has paid so far. */
  readonly paidToday = this.records.paidToday;
  /** A resumable run from an earlier visit (null when there is none). */
  readonly savedRun = signal<TournamentRunSnapshot | null>(this.readSavedRun());

  /** Everyone in the current field (for the crystal-ball pick strip). */
  readonly fieldList = signal<Trainer[]>([]);
  /** The run's champion call (null = no call made). */
  readonly pick = signal<TournamentPick | null>(null);
  /** Picks lock the moment you fight your first match. */
  readonly pickLocked = signal(false);
  /** Outcome of the call once the run is done (null when no call was made). */
  readonly pickResult = computed(() => {
    const p = this.pick();
    const champ = this.champion();
    if (!p || !champ || this.status() !== 'done') return null;
    return { ...p, hit: champ.id === p.trainerId };
  });

  /** Survival HP carry: trainer id → remaining HP per team member. */
  private readonly carry = new Map<string, number[]>();
  private chosenType: PokemonType | null = null;
  /** Per-run salt for simulation, weather and match seeds. */
  private runSalt = '';
  /** Attempts per match id (seeds per attempt), mirrored for the snapshot. */
  private readonly attempts = new AttemptCounter();
  private attemptCounts: Record<string, number> = {};
  /** Seed of the attempt the player just started (null between matches). */
  private readonly matchSeed = signal<string | null>(null);
  /** Id of the player match that was started but has not reported back yet. */
  private inProgress: string | null = null;
  /** The run is being given up: whatever finishes it pays nothing. */
  private forfeiting = false;

  /** League run (round-robin / swiss), its pending player match and winner. */
  private league: League | null = null;
  private readonly leagueMatch = signal<PlayerMatchSetup | null>(null);
  private readonly leagueWinner = signal<Trainer | null>(null);

  readonly champion = computed<Trainer | null>(() =>
    this.format() === 'single-elim' ? (this.bracket()?.champion ?? null) : this.leagueWinner(),
  );

  readonly rankedStandings = computed(() => {
    const s = this.standings();
    return s ? rankStandings(s) : [];
  });

  readonly playerEliminated = computed(() => {
    const b = this.bracket();
    if (!b || b.champion) return !!b?.champion && b.champion.id !== 'player';
    // Eliminated if the player no longer appears in any unplayed match and isn't champion.
    return !playerMatch(b) && !anyPlayerRemaining(b);
  });

  /** Everything the interactive player match needs (or null when none pending). */
  readonly currentMatchSetup = computed<PlayerMatchSetup | null>(() => {
    const base =
      this.format() === 'single-elim'
        ? bracketMatchSetup(this.bracket(), this.mode(), this.carry, this.runSalt)
        : this.leagueMatch();
    if (!base) return null;
    return { ...base, seed: this.matchSeed() ?? attemptSeed(base.match.id, 0, this.runSalt) };
  });

  /** Trainers still in the running (knocked-out ones can no longer be called or priced). */
  readonly contenders = computed<Trainer[]>(() => {
    const b = this.bracket();
    const gone = b ? eliminatedIds(b) : new Set<string>();
    return this.fieldList().filter((t) => !gone.has(t.id));
  });

  constructor() {
    // The saved cup belongs to whichever tab wrote it last.
    this.save.onExternalChange(TOURNAMENT_RUN_KEY, () => this.onRunChangedElsewhere());
  }

  /* --------------------------------------------------------------- public */

  /**
   * Start a tournament in the given mode + format (draft modes pause for picks in every
   * format). A saved run is replaced — the caller confirms and records it first via
   * {@link abandonSavedRun}.
   */
  async startMode(modeId: ModeId, format: BracketFormat = 'single-elim'): Promise<void> {
    const mode = modeById(modeId);
    this.reset();
    this.format.set(format);
    this.mode.set(mode);
    this.status.set('loading');
    try {
      if (mode.monotype) {
        this.chosenType = POKEMON_TYPES[Math.floor(Math.random() * POKEMON_TYPES.length)]!;
        this.monoType.set(this.chosenType);
      }
      if (mode.draft) {
        this.draftPool.set(await this.roster.draftPool(mode, 9, this.chosenType));
        this.status.set('draft');
        return;
      }

      const field = fieldSizeFor(format);
      const dtos = await this.roster.selectDtos(mode, field * mode.teamSize, this.chosenType);
      const teams = this.roster.distribute(dtos, field, mode.teamSize, mode.balanced);
      const trainers = this.records.injectRival(await this.roster.buildTrainers(teams, mode, 0));
      this.begin(format, trainers, mode);
    } catch {
      this.error.set('Could not load the tournament. Please try again.');
      this.status.set('idle');
    }
  }

  /** Finish a draft: the player's picks become their team, then the field (bracket or league) fills. */
  async confirmDraft(picks: Battler[]): Promise<void> {
    const mode = this.mode();
    if (!mode) return;
    const format = this.format();
    const field = fieldSizeFor(format);
    this.status.set('loading');
    try {
      // The CPU field never repeats a species from the player's draft board.
      const drafted = [...this.draftPool(), ...picks].map((b) => b.id);
      const dtos = await this.roster.selectDtos(
        mode,
        (field - 1) * mode.teamSize,
        this.chosenType,
        drafted,
      );
      const cpuTeams = this.roster.distribute(dtos, field - 1, mode.teamSize, mode.balanced);
      const cpu = this.records.injectRival(this.roster.buildCpuTrainers(cpuTeams, mode));
      const player = makeTrainer(0, true, picks);
      this.begin(format, [player, ...cpu], mode);
    } catch {
      this.error.set('Could not start the tournament. Please try again.');
      this.status.set('idle');
    }
  }

  /**
   * The player starts their pending match: the crystal ball locks, the attempt gets its own
   * seed and the match is marked in progress (and saved) — leaving it unfinished counts as
   * a loss.
   */
  beginMatch(): void {
    const setup = this.currentMatchSetup();
    if (!setup || this.status() !== 'ready') return;
    this.pickLocked.set(true);
    const id = setup.match.id;
    const attempt = this.attempts.next(id);
    this.attemptCounts = { ...this.attemptCounts, [id]: attempt + 1 };
    this.inProgress = id;
    this.matchSeed.set(attemptSeed(id, attempt, this.runSalt));
    this.persist();
  }

  /**
   * Record the result of the started match `matchId` as soon as its battle ends. Calling it
   * again, or for a match that is not the started one, does nothing.
   */
  settleMatch(matchId: string, outcome: MatchOutcome): void {
    if (this.inProgress !== matchId) return;
    this.recordPlayerOutcome(outcome.playerWon, outcome.playerFinalHp, outcome.foeFinalHp);
  }

  /** True while a started match has not reported back. */
  matchInProgress(): boolean {
    return this.inProgress !== null && this.status() === 'ready';
  }

  /**
   * A match that was started but never finished (the player navigated away mid-battle) is
   * settled as a loss. Call when the tournament screen opens.
   */
  settleAbandonedMatch(): void {
    if (!this.matchInProgress()) return;
    this.toast.show(
      {
        title: 'Match forfeited',
        text: 'You left your match — it counts as a loss.',
        icon: 'triangle-alert',
        kind: 'info',
      },
      6000,
    );
    this.recordPlayerOutcome(false);
  }

  /**
   * Record the human's match outcome, carry HP for Survival, then auto-resolve
   * every remaining CPU match up to the player's next match (or the champion).
   * `foeFinalHp` (when the match reports it) gives leagues real KO counts.
   */
  recordPlayerOutcome(playerWon: boolean, playerFinalHp?: number[], foeFinalHp?: number[]): void {
    if (this.status() !== 'ready') return;
    this.inProgress = null;
    this.matchSeed.set(null);
    if (this.format() !== 'single-elim') {
      this.recordLeagueOutcome(playerWon, playerFinalHp, foeFinalHp);
      return;
    }
    const b0 = this.bracket();
    const mode = this.mode();
    if (!b0 || !mode) return;
    const pm = playerMatch(b0);
    if (!pm) return;
    const playerIsA = !!pm.a?.isPlayer;
    const winnerSide: 0 | 1 = playerWon === playerIsA ? 0 : 1;
    const foe = (playerIsA ? pm.b : pm.a) as Trainer;
    if (foe?.isRival) this.records.recordRival(playerWon);
    if (playerWon) this.records.recordMatchWin();

    if (mode.hpCarry && playerWon && playerFinalHp) {
      const player = (playerIsA ? pm.a : pm.b) as Trainer;
      this.carry.set(player.id, playerFinalHp);
    }

    this.bracket.set(reportResult(b0, pm.id, winnerSide));
    this.resolveCpuMatches();
    this.persist();
  }

  /**
   * Give up the current run: every pending player match counts as a loss, so the run is
   * logged with its real placement (no free restarts) but pays nothing, then back to the
   * lobby.
   */
  forfeitRun(): void {
    this.asForfeit(() => {
      let guard = 0;
      while (this.status() === 'ready' && this.currentMatchSetup() && guard++ < 64) {
        this.recordPlayerOutcome(false);
      }
    });
    this.reset();
  }

  /** Continue the saved run (a match left mid-battle is settled as a loss). */
  resumeRun(): boolean {
    const snap = this.savedRun() ?? this.readSavedRun();
    if (!snap) return false;
    this.restore(snap);
    if (snap.inProgress) {
      this.inProgress = snap.inProgress;
      this.settleAbandonedMatch();
    }
    return true;
  }

  /** Record the saved run as given up (all pending matches lost) and clear it. */
  abandonSavedRun(): void {
    // Resuming may already settle the last open match, so it is part of the forfeit.
    this.asForfeit(() => {
      if (this.resumeRun()) this.forfeitRun();
    });
  }

  /**
   * Back to the mode-selection screen. Only a run this tab is playing clears the saved cup;
   * anything else in storage belongs to another tab and stays.
   */
  reset(): void {
    if (this.status() === 'ready') this.clearSavedRun();
    else this.savedRun.set(this.readSavedRun());
    this.clearRun();
  }

  /** Forget the run held in memory; storage is left alone. */
  private clearRun(): void {
    this.inProgress = null;
    this.matchSeed.set(null);
    this.runSalt = '';
    this.attempts.reset();
    this.attemptCounts = {};
    this.status.set('idle');
    this.error.set(null);
    this.mode.set(null);
    this.bracket.set(null);
    this.draftPool.set([]);
    this.monoType.set(null);
    this.carry.clear();
    this.chosenType = null;
    this.format.set('single-elim');
    this.standings.set(null);
    this.league = null;
    this.leagueMatch.set(null);
    this.leagueWinner.set(null);
    this.records.resetRun();
    this.fieldList.set([]);
    this.pick.set(null);
    this.pickLocked.set(false);
  }

  /** The mode rules (Inverse chart, Weather boost) a bracket match is played under. */
  matchRules(matchId: string): BattleRules | undefined {
    return rulesForMode(this.mode(), saltedKey(matchId, this.runSalt));
  }

  /* ------------------------------------------------------------- pick'em */

  /**
   * Payout of calling `t`, priced against the trainers still in the running — results already
   * shown (knocked-out CPU trainers) are not free value.
   */
  pickPrice(t: Trainer): { mult: number; payout: number } {
    const powers = this.contenders().map((x) => teamPower(x.team));
    const power = teamPower(t.team);
    return { mult: pickemMultiplier(power, powers), payout: pickemPayout(power, powers) };
  }

  /** Call the run's champion (allowed until your first match starts; not on a knocked-out trainer). */
  makePick(trainerId: string): void {
    if (this.pickLocked() || this.status() !== 'ready') return;
    const t = this.contenders().find((x) => x.id === trainerId);
    if (!t) return;
    this.pick.set({
      trainerId,
      name: t.isPlayer ? 'You' : t.name,
      avatar: t.avatar,
      ...this.pickPrice(t),
    });
    this.persist();
  }

  /** Withdraw the call (only while it isn't locked). */
  clearPick(): void {
    if (this.pickLocked()) return;
    this.pick.set(null);
    this.persist();
  }

  /** Lock the call — your first battle is starting. */
  lockPick(): void {
    this.pickLocked.set(true);
  }

  /* -------------------------------------------------------------- internals */

  private asForfeit(run: () => void): void {
    const before = this.forfeiting;
    this.forfeiting = true;
    try {
      run();
    } finally {
      this.forfeiting = before;
    }
  }

  /** Another tab wrote or cleared the saved cup: a run held here is stale and must not write. */
  private onRunChangedElsewhere(): void {
    const status = this.status();
    if (status === 'ready') {
      this.clearRun();
      this.toast.show({
        title: 'Cup changed in another tab',
        text: 'This tab stopped playing its older copy of the cup.',
        icon: 'triangle-alert',
        kind: 'info',
      });
    }
    this.savedRun.set(this.readSavedRun());
  }

  /** Start the run proper: a fresh salt, then the seeded bracket or the league. */
  private begin(format: BracketFormat, trainers: Trainer[], mode: TournamentMode): void {
    this.runSalt = `cup-${Math.floor(Math.random() * 1e9).toString(36)}`;
    if (format === 'single-elim') {
      const seeded = this.seed(trainers);
      this.fieldList.set(seeded);
      this.bracket.set(buildBracket(seeded));
      this.status.set('ready');
      this.resolveCpuMatches();
    } else {
      this.fieldList.set(trainers);
      this.startLeague(format, trainers, mode);
    }
    this.persist();
  }

  /** Power-seed a 16-strong field so the strongest teams are spread out. */
  private seed(trainers: Trainer[]): Trainer[] {
    const sorted = [...trainers].sort((a, b) => teamStrength(b) - teamStrength(a));
    return seedTrainers(sorted);
  }

  /** Auto-resolve CPU matches in the bracket and log the run once a champion stands. */
  private resolveCpuMatches(): void {
    const b = this.bracket();
    const mode = this.mode();
    if (!b || !mode) return;
    const next = runAiMatches(b, mode, this.carry, this.runSalt);
    this.bracket.set(next);
    if (next.champion) {
      this.status.set('done');
      this.logRun(playerPlacement(next), FIELD, next.champion);
    }
  }

  private startLeague(
    format: BracketFormat,
    trainers: Trainer[],
    mode: TournamentMode,
    state?: TournamentRunSnapshot['league'],
  ): void {
    if (format === 'single-elim') return;
    const saved = state ?? undefined;
    this.league = new League(format, trainers, mode.teamSize, mode, this.runSalt, saved);
    this.status.set('ready');
    this.syncLeague(this.league.advance());
  }

  private recordLeagueOutcome(
    playerWon: boolean,
    playerFinalHp?: number[],
    foeFinalHp?: number[],
  ): void {
    const result = this.league?.recordPlayerOutcome(playerWon, playerFinalHp, foeFinalHp);
    if (!result) return;
    if (result.foeIsRival) this.records.recordRival(playerWon);
    if (playerWon) this.records.recordMatchWin();
    this.syncLeague(result.finish);
    this.persist();
  }

  /** Mirror the league state machine into the signals; wrap up when it finished. */
  private syncLeague(finish: LeagueFinish | null): void {
    const lg = this.league;
    if (!lg) return;
    this.standings.set(lg.standings);
    this.leagueMatch.set(lg.match);
    if (!finish) return;
    this.leagueWinner.set(finish.champion);
    this.status.set('done');
    this.logRun(finish.placement, finish.field, finish.champion);
  }

  /* ------------------------------------------------------------ persistence */

  /** Snapshot the running cup (match boundaries); a finished or idle run clears it. */
  private persist(): void {
    const mode = this.mode();
    if (this.status() !== 'ready' || !mode) {
      if (this.status() === 'done') this.clearSavedRun();
      return;
    }
    const snap: TournamentRunSnapshot = {
      modeId: mode.id,
      format: this.format(),
      monoType: this.monoType(),
      runSalt: this.runSalt,
      field: this.fieldList(),
      bracket: this.format() === 'single-elim' ? this.bracket() : null,
      league: this.league ? this.league.toState() : null,
      carry: Object.fromEntries(this.carry),
      pick: this.pick(),
      pickLocked: this.pickLocked(),
      inProgress: this.inProgress,
      attempts: this.attemptCounts,
    };
    this.save.write(TOURNAMENT_RUN_KEY, snap);
    this.savedRun.set(null);
  }

  private clearSavedRun(): void {
    this.save.remove(TOURNAMENT_RUN_KEY);
    this.savedRun.set(null);
  }

  private readSavedRun(): TournamentRunSnapshot | null {
    return this.save.read<TournamentRunSnapshot | null>(TOURNAMENT_RUN_KEY, null, (v) =>
      parseTournamentRun(v),
    );
  }

  /** Rebuild the in-memory run from a snapshot. */
  private restore(snap: TournamentRunSnapshot): void {
    const mode = modeById(snap.modeId);
    this.reset();
    this.mode.set(mode);
    this.format.set(snap.format);
    this.monoType.set(snap.monoType);
    this.chosenType = snap.monoType;
    this.runSalt = snap.runSalt;
    for (const [id, n] of Object.entries(snap.attempts)) {
      for (let i = 0; i < n; i++) this.attempts.next(id);
    }
    this.attemptCounts = { ...snap.attempts };
    for (const [id, hp] of Object.entries(snap.carry)) this.carry.set(id, hp);
    this.fieldList.set(snap.field);
    this.pick.set(snap.pick);
    this.pickLocked.set(snap.pickLocked);
    if (snap.format === 'single-elim' && snap.bracket) {
      this.bracket.set(snap.bracket);
      this.status.set('ready');
      this.resolveCpuMatches();
    } else {
      this.startLeague(snap.format, snap.field, mode, snap.league);
    }
    this.persist();
  }

  private logRun(placement: number, field: number, champion: Trainer | null): void {
    const p = this.pick();
    this.records.log({
      placement,
      field,
      champion,
      mode: this.mode(),
      format: this.format(),
      pick: p ? { trainerId: p.trainerId, payout: p.payout } : null,
      forfeited: this.forfeiting,
    });
  }
}
