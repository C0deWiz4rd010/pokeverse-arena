import { Injectable, inject, signal } from '@angular/core';
import { DayPayStore } from '../../core/economy/day-pay.store';
import { SaveService } from '../../core/storage/save.service';
import { AttemptCounter, attemptSeed } from '../../core/utils/rng';
import { GAUNTLET, type EliteTrainer } from '../../game/arena/elite-four';
import { parseGauntletRun, type GauntletRunSnapshot } from '../../game/arena/gauntlet-run';
import { dummyMatch, playerTrainer } from '../../game/arena/match-setup';
import { CHAMPION_BOSS, PHASED_CHAMPION_LEVEL, RUN_RULESET } from '../../game/run/run-rules';
import type { Battler } from '../../game/engine';
import {
  trainerAvatar,
  type MatchOutcome,
  type PlayerMatchSetup,
  type Trainer,
} from '../../game/tournament';
import { ArenaProgressStore } from './arena-progress.store';
import { ArenaTeams, GAUNTLET_TEAM_SIZE } from './arena-teams.service';

const GAUNTLET_LEVEL = 75;
const STAGE_COINS = 60;
const CHAMPION_COINS = 300;
/** What each stage pays once a day, by 0-based index; the last one is the title fight. */
const STAGE_PAY: readonly number[] = GAUNTLET.map(
  (_, i) => STAGE_COINS + (i === GAUNTLET.length - 1 ? CHAMPION_COINS : 0),
);
/** What a full clear pays. */
export const GAUNTLET_DAY_COINS = STAGE_PAY.reduce((sum, pay) => sum + pay, 0);
/** Day ledger id of a 0-based stage. */
const stageId = (index: number) => `gauntlet:${index + 1}`;
/** Storage key of the resumable gauntlet run. */
export const GAUNTLET_RUN_KEY = 'arena:gauntlet-run';

interface GauntletRun {
  readonly trainers: readonly EliteTrainer[];
  index: number;
  playerHp: number[];
}

export interface GauntletView {
  readonly stageLabel: string;
  readonly index: number;
  readonly total: number;
  readonly foeName: string;
  readonly foeTitle: string;
}

/** What happens after a gauntlet match: keep going or the run is over (won the title / lost). */
export type GauntletStep = 'next' | 'over';

/**
 * The Champion Gauntlet: the Elite Four and the Champion back to back, HP carried between
 * fights. The Arena facade owns the screen status; this class owns the run.
 *
 * The run is snapshotted (`arena:gauntlet-run`) so it survives a reload, and every fight
 * that is shown is marked in progress: leaving it unfinished counts as a loss when the
 * player comes back (no free retries). Each attempt gets its own salted seed.
 */
@Injectable({ providedIn: 'root' })
export class ArenaGauntlet {
  private readonly teams = inject(ArenaTeams);
  private readonly progress = inject(ArenaProgressStore);
  private readonly save = inject(SaveService);
  private readonly dayPay = inject(DayPayStore);

  readonly setup = signal<PlayerMatchSetup | null>(null);
  readonly view = signal<GauntletView | null>(null);
  readonly result = signal<'won' | 'lost' | null>(null);
  /**
   * Coins paid for the stages won since this page loaded; null while none was won, so a
   * first-fight loss does not claim that today's coins are gone.
   */
  readonly earned = signal<number | null>(null);
  /** Coins the stages can still pay today, as of the last won stage. */
  readonly openToday = signal(GAUNTLET_DAY_COINS);
  /** 1-based stage of a run that can be continued (null when there is none). */
  /** 1-based stage of a saved run (same numbering as {@link persist}), or null. */
  readonly resumableStage = signal<number | null>(this.savedStage());

  private run: GauntletRun | null = null;
  private playerTeam: Battler[] = [];
  private runSalt = '';
  /** The Champion has a phase (false for runs saved before phases existed). */
  private phased = false;
  private readonly attempts = new AttemptCounter();
  private attemptCounts: Record<string, number> = {};
  /** A fight is on screen and has not reported back yet. */
  private inProgress = false;
  /** Set once the fight on screen is recorded, until {@link proceed} moves on. */
  private step: GauntletStep | null = null;

  /** True between {@link settle} and {@link proceed}. */
  isSettled(): boolean {
    return this.step !== null;
  }

  /** True while a run exists (in memory). */
  hasRun(): boolean {
    return this.run !== null;
  }

  /** Assemble the player's team and load the first fight. Throws a readable Error on failure. */
  async start(): Promise<void> {
    this.end();
    this.result.set(null);
    this.earned.set(null);
    this.playerTeam = this.teams.applyBadgeBoosts(
      // A full squad: the Elites bring four each and the Champion six (HP carries over).
      await this.teams.buildPlayerTeam(GAUNTLET_LEVEL, GAUNTLET_TEAM_SIZE),
      this.progress.badges(),
    );
    if (!this.playerTeam.length) throw new Error('Assemble a team in the Team Builder first.');
    this.runSalt = `gauntlet-${Math.floor(Math.random() * 1e9).toString(36)}`;
    this.attempts.reset();
    this.attemptCounts = {};
    this.phased = true;
    this.run = { trainers: GAUNTLET, index: 0, playerHp: this.playerTeam.map((m) => m.stats.hp) };
    this.persist();
    await this.loadMatch();
  }

  /** {@link settle} and {@link proceed} in one go. Call {@link loadMatch} on 'next'. */
  advance(outcome: MatchOutcome): GauntletStep {
    this.settle(outcome);
    return this.proceed();
  }

  /**
   * Record a finished fight (coins, HP carry, crown) and save it at once. The fight stays on
   * screen until {@link proceed}; only the first call per fight counts.
   */
  settle(outcome: MatchOutcome): void {
    const run = this.run;
    if (!run || this.step) return;
    this.inProgress = false;
    if (!outcome.playerWon) {
      this.result.set('lost');
      this.close();
      return;
    }
    run.playerHp = outcome.playerFinalHp.slice();
    // One claim per stage, so a reload or a new run cannot collect the same stage twice a day.
    const paid = this.dayPay.claim(stageId(run.index), STAGE_PAY[run.index]!);
    this.progress.addCoins(paid);
    this.earned.update((n) => (n ?? 0) + paid);
    this.openToday.set(
      STAGE_PAY.reduce(
        (sum, pay, i) => sum + Math.max(0, pay - this.dayPay.paidToday(stageId(i))),
        0,
      ),
    );
    run.index += 1;
    if (run.index >= run.trainers.length) {
      this.progress.crown();
      this.result.set('won');
      this.close();
      return;
    }
    this.step = 'next';
    this.persist();
  }

  /** Take the settled fight off the screen. */
  proceed(): GauntletStep {
    const step = this.step ?? 'over';
    this.step = null;
    this.setup.set(null);
    if (step === 'over') this.view.set(null);
    return step;
  }

  /** Close the run (the saved snapshot goes with it). */
  end(): void {
    this.close();
    this.step = null;
    this.setup.set(null);
    this.view.set(null);
  }

  /** The run is finished: drop it and its snapshot, but leave the screen as it is. */
  private close(): void {
    this.step = this.run ? 'over' : null;
    this.run = null;
    this.inProgress = false;
    this.save.remove(GAUNTLET_RUN_KEY);
    this.resumableStage.set(null);
  }

  /** Give up the run: it counts as lost. */
  forfeit(): void {
    if (this.run || this.resumableStage() !== null) this.result.set('lost');
    this.end();
  }

  /**
   * A fight that was on screen but never reported back (the player left the page) is
   * settled as a loss. Returns true when that happened.
   */
  settleAbandoned(): boolean {
    if (!this.run || !this.inProgress) return false;
    this.advance({ playerWon: false, playerFinalHp: [] });
    return true;
  }

  /**
   * Continue the run in memory or from storage. A fight left mid-battle is a loss
   * ('lost'); otherwise the current stage is loaded ('ready'). 'none' when nothing to resume.
   * Throws when the next fight cannot be loaded (the run stays resumable).
   */
  async resume(): Promise<'lost' | 'ready' | 'none'> {
    if (!this.run) {
      const snap = this.readSaved();
      if (!snap) {
        this.resumableStage.set(null);
        return 'none';
      }
      this.playerTeam = snap.playerTeam;
      this.phased = snap.ruleset === RUN_RULESET;
      this.runSalt = snap.runSalt;
      this.attempts.reset();
      for (const [id, n] of Object.entries(snap.attempts)) {
        for (let i = 0; i < n; i++) this.attempts.next(id);
      }
      this.attemptCounts = { ...snap.attempts };
      this.run = { trainers: GAUNTLET, index: snap.index, playerHp: snap.playerHp.slice() };
      this.inProgress = snap.inProgress;
    }
    this.result.set(null);
    if (this.settleAbandoned()) return 'lost';
    await this.loadMatch();
    return 'ready';
  }

  async loadMatch(): Promise<void> {
    this.step = null;
    const run = this.run;
    if (!run) throw new Error('There is no gauntlet run to continue.');
    const trainer = run.trainers[run.index]!;
    const boss = this.phased && trainer.champion ? CHAMPION_BOSS : undefined;
    const foeTeam = await this.teams.buildEliteTeam(
      boss ? { ...trainer, level: PHASED_CHAMPION_LEVEL } : trainer,
    );
    // Never fight an empty side (an offline load returns no Pokémon): fail loudly instead.
    if (!foeTeam.length) {
      throw new Error('Could not load the next challenger. Check your connection and retry.');
    }
    const id = `gauntlet-${trainer.id}`;
    const attempt = this.attempts.next(id);
    this.attemptCounts = { ...this.attemptCounts, [id]: attempt + 1 };
    const player = playerTrainer(this.playerTeam, true);
    const foe: Trainer = {
      id: trainer.id,
      name: trainer.name,
      title: trainer.title,
      avatar: trainerAvatar(`${trainer.name}-${trainer.id}`, trainer.champion),
      team: foeTeam,
    };
    this.setup.set({
      match: dummyMatch(id, player, foe),
      round: 'final',
      player,
      foe,
      playerTeam: this.playerTeam,
      foeTeam,
      aiTier: 'elite',
      playerStartHp: run.playerHp.slice(),
      seed: attemptSeed(id, attempt, this.runSalt),
      ...(boss ? { boss } : {}),
    });
    this.view.set({
      stageLabel: trainer.champion ? 'Champion' : `Elite ${run.index + 1}`,
      index: run.index + 1,
      total: run.trainers.length,
      foeName: trainer.name,
      foeTitle: trainer.title,
    });
    // The fight is on screen now: leaving it unfinished counts as a loss.
    this.inProgress = true;
    this.persist();
  }

  private persist(): void {
    const run = this.run;
    if (!run) return;
    const snap: GauntletRunSnapshot = {
      index: run.index,
      playerHp: run.playerHp,
      playerTeam: this.playerTeam,
      runSalt: this.runSalt,
      inProgress: this.inProgress,
      attempts: this.attemptCounts,
      ...(this.phased ? { ruleset: RUN_RULESET } : {}),
    };
    this.save.write(GAUNTLET_RUN_KEY, snap);
    this.resumableStage.set(run.index + 1);
  }

  private savedStage(): number | null {
    const saved = this.readSaved();
    return saved ? saved.index + 1 : null;
  }

  private readSaved(): GauntletRunSnapshot | null {
    return this.save.read<GauntletRunSnapshot | null>(GAUNTLET_RUN_KEY, null, (v) =>
      parseGauntletRun(v),
    );
  }
}
