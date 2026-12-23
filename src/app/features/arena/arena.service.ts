import { Injectable, computed, inject, signal } from '@angular/core';
import { typeColorVar } from '../../core/ui/format';
import { AttemptCounter } from '../../core/utils/rng';
import { appStore } from '../../core/storage/envelope-store';
import { readWallet } from '../../game/run/wallet';
import type { PokemonType } from '../../core/utils/type-chart';
import type { Battler } from '../../game/engine';
import {
  trainerAvatar,
  type MatchOutcome,
  type PlayerMatchSetup,
  type Trainer,
} from '../../game/tournament';
import {
  LEADER_LADDER,
  leaderLevel,
  leaderTier,
  type GymLeader,
} from '../../game/arena/gym-leaders';
import {
  arenaProgress,
  badgeBoostSummary,
  buildLadder,
  starsFor,
} from '../../game/arena/gym-progression';
import { gauntletUnlocked } from '../../game/arena/elite-four';
import { dummyMatch, playerTrainer } from '../../game/arena/match-setup';
import { ArenaGauntlet, GAUNTLET_DAY_COINS } from './arena-gauntlet.service';
import { ArenaProgressStore, type GymPayout } from './arena-progress.store';
import { I18nService } from '../../core/i18n/i18n.service';
import { dailyKey } from '../../game/daily/daily';
import { ArenaTeams, TEAM_SIZE } from './arena-teams.service';

export type { GauntletView } from './arena-gauntlet.service';

type Status = 'hub' | 'loading' | 'intro' | 'battle' | 'reward' | 'gauntlet' | 'error';

const REMATCH_BONUS_LEVEL = 12;

/** The pre-battle "VS" splash context. */
export interface IntroView {
  readonly leader: GymLeader;
  readonly level: number;
  readonly rematch: boolean;
  readonly foeTeam: Battler[];
  readonly playerTeam: Battler[];
  readonly boostSummary: string;
}

/** The post-battle reward summary. */
export interface ArenaReward {
  readonly leader: GymLeader;
  readonly won: boolean;
  readonly stars: 0 | 1 | 2 | 3;
  readonly bestStars: number;
  readonly coins: number;
  readonly payout: GymPayout;
  readonly firstClear: boolean;
  readonly gauntletJustUnlocked: boolean;
}

/**
 * Arena hub: a designed gym ladder with thematic battlefields, badge boosts, star
 * ratings, a pre-battle VS splash, a reward sequence, rematches, and a Champion
 * Gauntlet. Battles run through the shared deep-engine match component. Progress lives
 * in {@link ArenaProgressStore}, team building in {@link ArenaTeams} and the Elite Four run
 * in {@link ArenaGauntlet}.
 */
@Injectable({ providedIn: 'root' })
export class ArenaService {
  private readonly i18n = inject(I18nService);
  private readonly teams = inject(ArenaTeams);
  private readonly progressStore = inject(ArenaProgressStore);
  private readonly gauntlet = inject(ArenaGauntlet);

  readonly leaders = LEADER_LADDER;

  readonly status = signal<Status>('hub');
  readonly error = signal<string | null>(null);
  readonly setup = signal<PlayerMatchSetup | null>(null);
  readonly activeLeader = signal<GymLeader | null>(null);
  readonly intro = signal<IntroView | null>(null);
  readonly reward = signal<ArenaReward | null>(null);

  readonly badges = this.progressStore.badges;
  readonly isChampion = this.progressStore.isChampion;
  readonly coins = this.progressStore.coins;
  readonly stars = this.progressStore.stars;
  /** Bumped when the hub is shown, so coins earned in Spire or a cup show up there. */
  private readonly walletTick = signal(0);
  /**
   * The one coin wallet (Arena rewards, Spire banking, tournament prizes, modes), re-read whenever
   * the Arena pays out or the hub is opened ({@link refreshWallet}).
   */
  readonly wallet = computed(() => {
    this.coins();
    this.walletTick();
    return readWallet(appStore);
  });

  /** Re-read the wallet (other modes may have paid out since). Call when the hub opens. */
  refreshWallet(): void {
    this.walletTick.update((n) => n + 1);
  }

  readonly earnedCount = computed(() => this.badges().size);
  readonly total = computed(() => this.leaders.length);
  readonly ladder = computed(() => buildLadder(this.badges()));
  readonly progress = computed(() => arenaProgress(this.badges()));
  readonly gauntletOpen = computed(() => gauntletUnlocked(this.badges()));
  readonly boostSummary = computed(() => badgeBoostSummary(this.badges(), (s) => this.i18n.t(s)));
  readonly totalStars = computed(() => Object.values(this.stars()).reduce((a, b) => a + b, 0));

  readonly gauntletSetup = this.gauntlet.setup;
  readonly gauntletView = this.gauntlet.view;
  readonly gauntletResult = this.gauntlet.result;
  readonly gauntletEarned = this.gauntlet.earned;
  readonly gauntletOpenToday = this.gauntlet.openToday;
  readonly gauntletDayCoins = GAUNTLET_DAY_COINS;

  private isRematch = false;
  /** A gym battle is on screen and has not reported back yet. */
  private gymInProgress = false;
  /** Attempts per gym match id — every retry rolls fresh luck. */
  private readonly attempts = new AttemptCounter();
  /** Session salt so a reload does not replay the exact same luck. */
  private readonly sessionSalt = `arena-${Math.floor(Math.random() * 1e9).toString(36)}`;

  hasBadge(type: PokemonType): boolean {
    return this.progressStore.hasBadge(type);
  }

  starsFor(type: PokemonType): number {
    return this.progressStore.starsFor(type);
  }

  /* ---------------------------------------------------------- single gym */

  /** Prepare a challenge and show the VS splash (does not start the battle yet). */
  async challenge(leader: GymLeader, rematch = false): Promise<void> {
    this.status.set('loading');
    this.error.set(null);
    this.reward.set(null);
    this.isRematch = rematch;
    this.activeLeader.set(leader);
    try {
      const level = leaderLevel(leader.order) + (rematch ? REMATCH_BONUS_LEVEL : 0);
      const [foeTeam, rawPlayerTeam] = await Promise.all([
        this.teams.buildLeaderTeam(leader, level, rematch),
        this.teams.buildPlayerTeam(level),
      ]);
      if (!foeTeam.length || !rawPlayerTeam.length)
        throw new Error('Could not assemble a team for this challenge.');
      const playerTeam = this.teams.applyBadgeBoosts(rawPlayerTeam, this.badges());

      const foe: Trainer = {
        id: `leader-${leader.type}`,
        name: leader.name,
        title: leader.title,
        avatar: trainerAvatar(`${leader.name}-${leader.type}`, rematch),
        team: foeTeam,
      };
      const player = playerTrainer(playerTeam);
      this.setup.set({
        match: dummyMatch(`gym-${leader.type}${rematch ? '-r' : ''}`, player, foe),
        round: 'final',
        player,
        foe,
        playerTeam,
        foeTeam,
        aiTier: rematch ? 'elite' : leaderTier(leader.order),
        field: leader.gymField,
        accent: typeColorVar(leader.type),
        foeAce: leader.dialogue.ace,
      });
      this.intro.set({
        leader,
        level,
        rematch,
        foeTeam,
        playerTeam,
        boostSummary: this.boostSummary(),
      });
      this.status.set('intro');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Something went wrong. Try again.');
      this.status.set('error');
      this.activeLeader.set(null);
    }
  }

  rematch(leader: GymLeader): void {
    void this.challenge(leader, true);
  }

  /**
   * Commit the VS splash → enter the battle. The attempt gets its own seed (a retry rolls
   * fresh luck) and the fight is marked in progress: leaving it unfinished is a loss.
   */
  beginBattle(): void {
    const setup = this.setup();
    if (!setup) return;
    const seed = this.attempts.nextSeed(setup.match.id, this.sessionSalt);
    this.setup.set({ ...setup, seed });
    this.gymInProgress = true;
    this.status.set('battle');
  }

  /**
   * Settle fights the player walked away from (the screen was left mid-battle): a gym
   * battle or a gauntlet fight counts as lost. Call when the Arena screen opens.
   */
  settleAbandonedMatch(): void {
    if (this.status() === 'battle') {
      if (this.reward()) this.showReward();
      else if (this.gymInProgress) this.finish({ playerWon: false, playerFinalHp: [] });
      return;
    }
    if (this.status() !== 'gauntlet') return;
    if (this.gauntlet.isSettled()) void this.continueGauntlet();
    else if (this.gauntlet.settleAbandoned()) this.status.set('hub');
  }

  /** The player pressed Continue on the result card: show the reward. */
  finish(outcome: MatchOutcome): void {
    if (!this.activeLeader()) {
      this.gymInProgress = false;
      this.status.set('hub');
      return;
    }
    this.settle(outcome);
    this.showReward();
  }

  /**
   * Record and save the result as soon as the battle ends, while the result card is still up.
   * Only the first call per challenge counts.
   */
  settle(outcome: MatchOutcome): void {
    const leader = this.activeLeader();
    if (!leader || !this.setup() || this.reward()) return;
    this.gymInProgress = false;
    const survivors = outcome.playerFinalHp.filter((hp) => hp > 0).length;
    const teamSize = this.setup()?.playerTeam.length ?? TEAM_SIZE;
    const stars = outcome.playerWon ? starsFor(survivors, teamSize) : 0;
    const firstClear = outcome.playerWon && !this.hasBadge(leader.type);
    const before = this.gauntletOpen();

    let coins = 0;
    let payout: GymPayout = 'none';
    if (outcome.playerWon) {
      payout = this.progressStore.claimGymPayout(leader.type, dailyKey());
      const base = leader.order * 10 + stars * 8;
      if (payout === 'first') coins = base + 40 + (this.isRematch ? 30 : 0);
      else if (payout === 'rematch') coins = Math.round(base / 2);
      this.progressStore.addCoins(coins);
      if (firstClear) this.progressStore.awardBadge(leader.type);
      this.progressStore.recordStars(leader.type, stars);
    }

    this.reward.set({
      leader,
      won: outcome.playerWon,
      stars,
      bestStars: this.starsFor(leader.type),
      coins,
      payout,
      firstClear,
      gauntletJustUnlocked: !before && this.gauntletOpen(),
    });
  }

  private showReward(): void {
    if (!this.reward()) return;
    this.setup.set(null);
    this.intro.set(null);
    this.status.set('reward');
  }

  /** Dismiss the reward screen back to the hub. */
  closeReward(): void {
    this.reward.set(null);
    this.activeLeader.set(null);
    this.status.set('hub');
  }

  /**
   * Back to the hub. Leaving a gym battle that is already running counts as a loss (the
   * reward screen shows the defeat) — there are no free retries.
   */
  abandon(): void {
    if (this.status() === 'battle') {
      if (this.reward()) {
        this.showReward();
        return;
      }
      if (this.gymInProgress) {
        this.finish({ playerWon: false, playerFinalHp: [] });
        return;
      }
    }
    this.setup.set(null);
    this.intro.set(null);
    this.activeLeader.set(null);
    this.error.set(null);
    this.status.set('hub');
  }

  resetProgress(): void {
    this.progressStore.reset();
    this.reward.set(null);
  }

  /* --------------------------------------------------------- the gauntlet */

  /** Stage (1-based) of a gauntlet run that can be continued, or null. */
  readonly gauntletResumable = this.gauntlet.resumableStage;

  async startGauntlet(): Promise<void> {
    if (!this.gauntletOpen()) return;
    this.status.set('loading');
    this.error.set(null);
    try {
      await this.gauntlet.start();
      this.status.set('gauntlet');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Could not start the gauntlet.');
      this.status.set('error');
    }
  }

  /** Continue a saved / interrupted gauntlet (a fight left mid-battle counts as lost). */
  async resumeGauntlet(): Promise<void> {
    this.status.set('loading');
    this.error.set(null);
    try {
      const step = await this.gauntlet.resume();
      this.status.set(step === 'ready' ? 'gauntlet' : 'hub');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Could not load the next challenger.');
      this.status.set('error');
    }
  }

  /** Record and save a gauntlet fight as soon as it ends (once per fight). */
  settleGauntletMatch(outcome: MatchOutcome): void {
    this.gauntlet.settle(outcome);
  }

  /** The player pressed Continue: settle if not done yet, then move on. */
  finishGauntletMatch(outcome: MatchOutcome): Promise<void> {
    this.settleGauntletMatch(outcome);
    return this.continueGauntlet();
  }

  private async continueGauntlet(): Promise<void> {
    if (this.gauntlet.proceed() === 'over') {
      this.status.set('hub');
      return;
    }
    await this.loadGauntletStage();
  }

  /** Load the current stage again after a failed load (HP and progress are kept). */
  retryGauntletMatch(): Promise<void> {
    return this.loadGauntletStage();
  }

  /** True when the error screen belongs to a gauntlet run that can retry its stage. */
  canRetryGauntlet(): boolean {
    return this.gauntlet.hasRun() && this.gauntletSetup() === null;
  }

  abandonGauntlet(): void {
    this.gauntlet.forfeit();
    this.error.set(null);
    this.status.set('hub');
  }

  private async loadGauntletStage(): Promise<void> {
    this.status.set('loading');
    this.error.set(null);
    try {
      await this.gauntlet.loadMatch();
      this.status.set('gauntlet');
    } catch (err) {
      this.error.set(err instanceof Error ? err.message : 'Could not load the next challenger.');
      this.status.set('error');
    }
  }
}
