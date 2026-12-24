import { Injectable, computed, inject, signal } from '@angular/core';
import { AttemptCounter, SeededRng } from '../../core/utils/rng';
import { omenRules, type AiTier, type Battler, type ItemId } from '../../game/engine';
import {
  ITEM_SELL_VALUE,
  coinsEarned,
  firstFreeHolder,
  giveItem,
  grantRelic,
} from '../../game/run/run-economy';
import {
  healFractions,
  playerTrainer,
  readBackHp,
  runFoe,
  runMatchSetup,
  startHpFor,
} from '../../game/run/run-match';
import {
  canStartDailyRun,
  finishDailyRun,
  parseDailyRun,
  startDailyRun,
  type DailyRunRecord,
} from '../../game/run/daily-run';
import {
  parseOdysseyRun,
  type DazedFoe,
  type OdysseyRunSnapshot,
} from '../../game/run/run-snapshot';
import { healScale, sanitizePacts, type PactId } from '../../game/run/pacts';
import { RUN_RULESET } from '../../game/run/run-rules';
import { SealStore } from '../pacts/seal.store';
import { dailyKey } from '../../game/daily/daily';
import { tr, type I18nText } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { scaleStats } from '../../game/tournament';
import { SaveService } from '../../core/storage/save.service';
import { DailyService } from '../battle/daily.service';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { CollectionService } from '../../core/collection/collection.service';
import { recordProgress } from '../../core/progress/record';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { idFromUrl, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { evolutionAt, levelUpEvolutions } from '../../game/evolution/evolution';
import type { MatchOutcome, PlayerMatchSetup } from '../../game/tournament';
import {
  LEVEL_CAP,
  coinsForWave,
  dailyStarter,
  generateOdysseyRewards,
  generateOdysseyShop,
  heldItemName,
  levelGain,
  loadOdysseyMeta,
  recordOdysseyRun,
  starterRoster,
  unlockSpecies,
  waveSpec,
  type OdysseyMeta,
  type OdysseyReward,
  type OdysseyShopEntry,
  type WaveRules,
  type WaveSpec,
} from '../../game/odyssey/odyssey';
import { applyRelicsToTeam, relicById, type RelicId } from '../../game/spire/relics';

export type OdysseyPhase =
  | 'hub'
  | 'starter'
  | 'wave'
  | 'battle'
  | 'catch'
  | 'reward'
  | 'shop'
  | 'lost';

interface Evolution {
  readonly to: string;
  readonly toId: number;
}

/** A member after gaining levels, and what it evolved into on the way. */
interface Rebuilt {
  readonly mon: Battler;
  readonly from: string;
  readonly evolvedTo: Evolution | null;
}

const PARTY_CAP = 6;
const START_LEVEL = 15;
const START_BALLS = 5;
const RUN_KEY = 'odyssey:run';
/** The daily march's own record (one counted attempt per day). */
export const ODYSSEY_DAILY_KEY = 'odyssey:daily';

export interface DazeState {
  readonly dexId: number;
  readonly name: string;
  readonly sprite: string;
  readonly chance: number;
}

/** A held item waiting for its holder (the whole team already holds something). */
export interface OdysseyItemChoice {
  readonly item: ItemId;
  readonly name: string;
  /** What happens once it is placed: the wave ends ('advance') or the trader stays open. */
  readonly then: 'advance' | 'stay';
}

/**
 * Odyssey run orchestration — an endless seeded march through cycling biomes.
 * Every victory dazes the lead foe for a catch attempt, the team levels (and
 * auto-evolves) between waves, and each caught species permanently joins the
 * starter roster ({@link OdysseyMeta}) and the trainer's collection. Fights reuse
 * `pv-tournament-match`.
 *
 * Fainted members stay fainted until a heal. The run is snapshotted at every stage of a
 * wave; a fight is marked in progress when it starts, so leaving or reloading mid-fight
 * counts as a loss. A finished fight is saved at once ({@link settle}). Daily marches (fixed seed and starter, one counted attempt per day) keep
 * their own record.
 */
@Injectable({ providedIn: 'root' })
export class OdysseyService {
  private readonly battle = inject(BattlerFactory);
  private readonly api = inject(PokeApiClient);
  private readonly save = inject(SaveService);
  private readonly collection = inject(CollectionService);
  private readonly dailyClock = inject(DailyService);
  private readonly seals = inject(SealStore);

  readonly phase = signal<OdysseyPhase>('hub');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  /** English source text (with `{0}` slots) and its parameters; the template translates it. */
  readonly toast = signal<string | null>(null);
  readonly toastParams = signal<readonly unknown[]>([]);
  /** True when the run that just ended set a new best wave (a tie is not a record). */
  readonly newBest = signal(false);
  /** The daily march's record (today's attempt, best, streak). */
  readonly daily = signal<DailyRunRecord>(
    this.save.read(ODYSSEY_DAILY_KEY, parseDailyRun(null), (v) => parseDailyRun(v)),
  );
  readonly dailyAvailable = computed(() =>
    // DailyService.today is a signal-backed day key that refreshes past UTC midnight.
    canStartDailyRun(this.daily(), this.dailyClock.today),
  );
  /** A held item waiting for the player to pick its holder. */
  readonly itemChoice = signal<OdysseyItemChoice | null>(null);

  readonly meta = signal<OdysseyMeta>(loadOdysseyMeta());
  /** A run saved at the start of its latest wave — offered as "Continue run". */
  readonly savedRun = signal<OdysseyRunSnapshot | null>(
    parseOdysseyRun(this.save.read(RUN_KEY, null)),
  );
  readonly wave = signal(0);
  readonly balls = signal(0);
  readonly coins = signal(0);
  readonly relics = signal<RelicId[]>([]);
  readonly isDaily = signal(false);
  /** The march has boss phases and omens (false for runs saved before they existed). */
  readonly phased = signal(false);
  /** Pacts sworn for the running march. */
  readonly pacts = signal<readonly PactId[]>([]);
  readonly spec = signal<WaveSpec | null>(null);
  readonly setup = signal<PlayerMatchSetup | null>(null);
  readonly rewards = signal<OdysseyReward[]>([]);
  readonly shop = signal<OdysseyShopEntry[]>([]);
  readonly daze = signal<DazeState | null>(null);
  /** Species (dex ids) newly unlocked during this run, for the summary. */
  readonly runUnlocks = signal<number[]>([]);

  private readonly party = signal<Battler[]>([]);
  private readonly hpFraction = signal<number[]>([]);
  /** The team as it stands (for the held-item picker). */
  readonly partyMembers = this.party.asReadonly();
  private seed = '';
  private dailyDay: string | null = null;
  private catchAttempt = 0;
  private readonly attempts = new AttemptCounter();
  /** The foe team of the wave just fought (for the daze panel). */
  private lastFoe: Battler[] = [];
  /** The relic-boosted team built for the active fight (for HP read-back). */
  private activeTeam: Battler[] = [];
  /**
   * Bumped whenever the current run is replaced or ends early. Every async step remembers it
   * and drops its result when it changed, so an abandoned run can never come back.
   */
  private generation = 0;
  /** The outcome of the fight on screen, once it is settled (saved) but not yet continued. */
  private settled: { readonly won: boolean } | null = null;
  /** The beaten lead foe while the team levels up. */
  private pendingDazed: DazedFoe | null = null;
  /** Relics owned when the open trader was stocked (the stock is regenerated from them). */
  private shopOwned: RelicId[] = [];

  readonly partyView = computed(() => {
    return this.party().map((m, i) => ({
      mon: m,
      hpPct: Math.round((this.hpFraction()[i] ?? 0) * 100),
    }));
  });

  readonly starters = computed(() => starterRoster(this.meta()));
  readonly relicList = computed(() =>
    this.relics()
      .map((id) => relicById(id))
      .filter((r) => !!r),
  );

  /* --------------------------------------------------------------- setup */

  /**
   * Start a new march. A daily march books today's single counted attempt and starts with
   * the day's seeded starter (the same for everyone); a regular march goes to the starter
   * pick. A saved run must be given up first ({@link abandonSavedRun}).
   */
  startNewRun(daily = false): void {
    this.error.set(null);
    this.setToast(null);
    this.newBest.set(false);
    if (daily) {
      const today = dailyKey();
      if (!canStartDailyRun(this.daily(), today)) {
        this.error.set('Today’s daily march is done — come back tomorrow.');
        return;
      }
      // The day's single attempt is booked once the daily starter has loaded (pickStarter).
      this.dailyDay = today;
      this.seed = `odyssey-daily-${today}`;
    } else {
      this.dailyDay = null;
      this.seed = `ody-${Math.floor(Math.random() * 1e9)}`;
    }
    this.newGeneration();
    this.isDaily.set(daily);
    this.phased.set(true);
    this.pacts.set([]);
    this.attempts.reset();
    this.runUnlocks.set([]);
    this.itemChoice.set(null);
    this.phase.set('starter');
    if (daily) void this.pickStarter(dailyStarter(this.seed));
  }

  /** Give up the saved run: it counts toward the records (best wave, runs, daily). */
  abandonSavedRun(): void {
    const run = this.savedRun();
    if (!run) return;
    this.newGeneration();
    this.meta.set(recordOdysseyRun(this.meta(), run.wave));
    if (run.isDaily) {
      this.setDaily(finishDailyRun(this.daily(), run.dailyKey ?? dailyKey(), run.wave));
    }
    this.save.remove(RUN_KEY);
    this.savedRun.set(null);
  }

  /**
   * A fight the player walked away from (the screen was left mid-battle) counts as lost.
   * Call when the Odyssey screen opens.
   */
  settleAbandonedFight(): void {
    if (this.phase() !== 'battle' || !this.setup()) return;
    // The fight was already over: carry on as if "Continue" had been pressed.
    if (this.settled) {
      this.continueAfterFight();
      return;
    }
    this.setup.set(null);
    this.endRun();
    this.setToast('You left the fight — it counts as a loss.');
  }

  async pickStarter(dexId: number, pacts: readonly PactId[] = []): Promise<void> {
    if (this.busy()) return;
    const run = this.generation;
    this.busy.set(true);
    this.error.set(null);
    try {
      const mon = await this.battle.buildBattler(dexId, START_LEVEL);
      // "Back" while loading: nothing starts and the daily stays unspent.
      if (run !== this.generation) return;
      if (this.isDaily() && this.dailyDay) {
        if (!canStartDailyRun(this.daily(), this.dailyDay)) {
          this.error.set('Today’s daily march is done — come back tomorrow.');
          this.phase.set('hub');
          return;
        }
        this.setDaily(startDailyRun(this.daily(), this.dailyDay));
      }
      this.pacts.set(this.isDaily() ? [] : sanitizePacts(pacts));
      this.party.set([mon]);
      this.hpFraction.set([1]);
      this.balls.set(START_BALLS);
      this.coins.set(0);
      this.relics.set([]);
      this.wave.set(0);
      this.nextWave();
    } catch {
      if (run !== this.generation) return;
      this.error.set('Your starter overslept. Pick again.');
      // A daily starter is fixed: back to the hub, where the (unspent) daily can be retried.
      this.phase.set(this.isDaily() ? 'hub' : 'starter');
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }

  /* ---------------------------------------------------------------- waves */

  private nextWave(): void {
    const wave = this.wave() + 1;
    this.wave.set(wave);
    this.spec.set(waveSpec(wave, this.seed, this.waveRules()));
    this.phase.set('wave');
    this.persistRun('wave');
  }

  private waveRules(): WaveRules | undefined {
    return this.phased() ? { pacts: this.pacts() } : undefined;
  }

  /**
   * Pick up the saved run where it stood. A fight that was in progress when the page was
   * left counts as lost; a won wave resumes on its reward draft, a trader visit at the trader.
   */
  resumeRun(): void {
    const run = this.savedRun();
    if (!run) return;
    this.newGeneration();
    this.seed = run.seed;
    this.isDaily.set(run.isDaily);
    this.dailyDay = run.isDaily ? (run.dailyKey ?? dailyKey()) : null;
    this.party.set(run.party);
    this.hpFraction.set(run.hpFraction);
    this.coins.set(run.coins);
    this.relics.set(run.relics);
    this.balls.set(run.balls);
    this.wave.set(run.wave);
    this.runUnlocks.set(run.runUnlocks);
    this.phased.set(run.ruleset === RUN_RULESET);
    this.pacts.set(run.pacts ?? []);
    this.spec.set(waveSpec(run.wave, run.seed, this.waveRules()));
    this.setup.set(null);
    this.daze.set(null);
    const pending = run.pendingItem;
    this.itemChoice.set(pending ? { ...pending, name: heldItemName(pending.item) } : null);
    this.error.set(null);
    this.setToast(null);
    this.newBest.set(false);
    switch (run.stage) {
      case 'battle':
        // Leaving mid-fight is a loss, never a free retry.
        this.endRun();
        this.setToast('You left the fight — it counts as a loss.');
        return;
      case 'levelup': {
        const spec = waveSpec(run.wave, run.seed);
        const dexId = spec.species[spec.species.length - 1]!;
        this.pendingDazed = run.dazed ?? {
          dexId,
          name: `#${dexId}`,
          sprite: officialArtwork(dexId),
        };
        // No setup: the battle screen shows the "growing stronger" spinner.
        this.phase.set('battle');
        void this.afterVictory();
        return;
      }
      case 'reward':
        if (pending) {
          // The reward was already taken: only its holder is still open.
          this.rewards.set([]);
          this.phase.set('reward');
          return;
        }
        this.finishCatch();
        return;
      case 'shop': {
        this.shopOwned = run.shopOwned ?? run.relics;
        const fresh = generateOdysseyShop(run.wave, run.seed, this.shopOwned);
        const left = new Set((run.shopStock ?? []).map((p) => String(p)));
        this.shop.set(run.shopStock ? fresh.filter((e) => left.has(String(e.payload))) : fresh);
        this.phase.set('shop');
        return;
      }
      default:
        this.phase.set('wave');
    }
  }

  private persistRun(stage: NonNullable<OdysseyRunSnapshot['stage']>): void {
    const pending = this.itemChoice();
    const snapshot: OdysseyRunSnapshot = {
      seed: this.seed,
      wave: this.wave(),
      balls: this.balls(),
      isDaily: this.isDaily(),
      runUnlocks: this.runUnlocks(),
      coins: this.coins(),
      relics: this.relics(),
      party: this.party(),
      hpFraction: this.hpFraction(),
      stage,
      ...(this.phased() ? { ruleset: RUN_RULESET } : {}),
      ...(this.pacts().length ? { pacts: [...this.pacts()] } : {}),
      ...(stage === 'shop'
        ? { shopStock: this.shop().map((e) => e.payload), shopOwned: this.shopOwned }
        : {}),
      ...(stage === 'levelup' && this.pendingDazed ? { dazed: this.pendingDazed } : {}),
      ...(pending ? { pendingItem: { item: pending.item, then: pending.then } } : {}),
      ...(this.dailyDay ? { dailyKey: this.dailyDay } : {}),
    };
    this.save.write(RUN_KEY, snapshot);
    this.savedRun.set(snapshot);
  }

  async fight(): Promise<void> {
    const spec = this.spec();
    if (!spec || this.busy()) return;
    const run = this.generation;
    this.busy.set(true);
    this.error.set(null);
    try {
      // All or nothing: a failed download must never shrink the foe team.
      const foeTeam = (
        await Promise.all(spec.species.map((id) => this.battle.buildBattler(id, spec.level)))
      )
        // Past the level cap the march keeps scaling: stat boosts and held items per loop.
        .map((b, i) => ({
          ...b,
          stats: spec.statBoost > 1 ? scaleStats(b.stats, spec.statBoost) : b.stats,
          ...(spec.items[i] ? { item: spec.items[i] } : {}),
        }));
      if (run !== this.generation) return;
      if (!foeTeam.length) throw new Error('no foe');
      this.settled = null;
      this.lastFoe = foeTeam;
      // Relics boost the live team for this fight; HP rides as fractions of the boosted max.
      const playerTeam = applyRelicsToTeam(this.party(), this.relics());
      this.activeTeam = playerTeam;
      const player = playerTrainer(playerTeam, true, 'Wanderer');
      const foeName =
        spec.kind === 'boss'
          ? `${spec.biome.name} Guardian`
          : spec.kind === 'elite'
            ? 'Elite Pack'
            : 'Wild Encounter';
      const foe = {
        ...runFoe(foeName, spec.biome.name, foeTeam, spec.kind === 'boss'),
        id: `w${spec.wave}`,
      };
      const aiTier: AiTier = spec.wave < 10 ? 'basic' : spec.wave < 30 ? 'strong' : 'elite';
      // Guardians impose their biome's field condition from turn one.
      const field =
        spec.kind === 'boss'
          ? { weather: spec.biome.field.weather, terrain: spec.biome.field.terrain }
          : undefined;
      const matchId = `ody-${spec.wave}`;
      this.setup.set({
        ...runMatchSetup({
          matchId,
          player,
          foe,
          aiTier,
          // Fainted members stay fainted (0 HP) until healed.
          playerStartHp: startHpFor(playerTeam, this.hpFraction()),
          seed: this.attempts.nextSeed(matchId, this.seed),
          rules: spec.omen ? omenRules(spec.omen) : undefined,
          boss: spec.boss,
          teraLocked: this.pacts().includes('unlit-crystal'),
          noSwitch: this.pacts().includes('no-retreat'),
        }),
        field,
        accent: spec.biome.tint,
      });
      this.phase.set('battle');
      // The fight is on: leaving or reloading before it ends counts as a loss.
      this.persistRun('battle');
    } catch {
      if (run !== this.generation) return;
      this.error.set('The wave scattered. Try again.');
      this.phase.set('wave');
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }

  /**
   * Compute and save the outcome the moment the fight ends, so a reload on the victory screen
   * keeps a win and a loss ends the run. The screen does not change; safe to call twice.
   */
  settle(outcome: MatchOutcome): void {
    if (!this.setup() || this.settled) return;
    this.hpFraction.set(
      readBackHp(this.activeTeam, outcome.playerFinalHp, this.hpFraction(), this.party().length),
    );
    this.settled = { won: outcome.playerWon };
    if (!outcome.playerWon) {
      this.recordEnd();
      return;
    }
    const spec = this.spec()!;
    this.addCoins(coinsForWave(spec.wave, spec.kind));
    if (spec.kind === 'boss') this.seals.earn('odyssey', this.pacts(), spec.wave);
    // The defeated lead foe is dazed — one catch window while balls last.
    const lead = this.lastFoe[this.lastFoe.length - 1];
    const dexId = lead?.id ?? spec.species[spec.species.length - 1]!;
    this.pendingDazed = {
      dexId,
      name: lead?.name ?? `#${dexId}`,
      sprite: lead?.sprite ?? officialArtwork(dexId),
    };
    // Saved before the (slow) level-up: a reload resumes it instead of losing the fight.
    this.persistRun('levelup');
  }

  /** "Continue" on the finished fight: settle it (if not done yet) and move on. */
  onBattleFinished(outcome: MatchOutcome): void {
    this.settle(outcome);
    this.continueAfterFight();
  }

  private continueAfterFight(): void {
    const settled = this.settled;
    if (!settled) return;
    this.settled = null;
    this.setup.set(null);
    if (settled.won) void this.afterVictory();
    else this.phase.set('lost');
  }

  private async afterVictory(): Promise<void> {
    const spec = this.spec()!;
    const run = this.generation;
    // Shown as "Your team is growing stronger…" until the catch panel opens.
    this.busy.set(true);
    try {
      await this.levelUpTeam(levelGain(spec.kind));
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
    if (run !== this.generation || !this.pendingDazed) return;
    // Levelled: a reload from here on resumes on the reward draft (the catch window is lost).
    this.persistRun('reward');
    this.catchAttempt = 0;
    this.daze.set({ ...this.pendingDazed, chance: spec.catchChance });
    this.phase.set('catch');
  }

  /* ---------------------------------------------------------------- catch */

  throwBall(): void {
    const d = this.daze();
    if (!d || this.balls() <= 0 || this.busy()) return;
    this.balls.update((b) => b - 1);
    const rng = new SeededRng(`${this.seed}-catch-${this.wave()}-${this.catchAttempt++}`);
    if (rng.chance(d.chance)) {
      void this.captureDazed(d);
      return;
    }
    // A thrown ball is spent, reload or not.
    this.persistRun('reward');
    this.setToast(
      this.balls() > 0
        ? 'It broke free! Throw again?'
        : 'It broke free — and that was your last ball.',
    );
    if (this.balls() <= 0) this.finishCatch();
  }

  private async captureDazed(d: DazeState): Promise<void> {
    const wasNew = !this.meta().unlocked.includes(d.dexId);
    this.meta.set(unlockSpecies(this.meta(), d.dexId));
    // Every catch also counts for the trainer's living dex.
    this.collection.register(d.dexId, { source: 'odyssey' });
    recordProgress({ kind: 'catch', dex: d.dexId });
    if (wasNew) this.runUnlocks.update((u) => [...u, d.dexId]);
    if (this.party().length >= PARTY_CAP) {
      this.setToast(
        `Caught! The team is full — it joins your starter roster${wasNew ? ' (new!)' : ''}.`,
      );
      this.finishCatch();
      return;
    }
    const run = this.generation;
    this.busy.set(true);
    // The ball is spent already, even if the recruit is still on its way.
    this.persistRun('reward');
    try {
      const spec = this.spec()!;
      const level = Math.min(LEVEL_CAP, Math.max(START_LEVEL, spec.baseLevel - 2));
      const mon = await this.battle.buildBattler(d.dexId, level);
      if (run !== this.generation) return;
      this.party.set([...this.party(), mon]);
      this.hpFraction.set([...this.hpFraction(), 1]);
      this.setToast(
        `Caught! ${titleCase(mon.name)} joins the march${wasNew ? ' — new starter unlocked!' : ''}.`,
      );
    } catch {
      if (run === this.generation) this.setToast('Caught! It joins your starter roster.');
    }
    if (run !== this.generation) return;
    this.busy.set(false);
    this.finishCatch();
  }

  skipCatch(): void {
    this.finishCatch();
  }

  private finishCatch(): void {
    this.daze.set(null);
    this.rewards.set(generateOdysseyRewards(this.wave(), this.seed));
    this.phase.set('reward');
    // Snapshot after the catch window: thrown balls and a new party member survive a reload.
    this.persistRun('reward');
  }

  /* -------------------------------------------------------------- rewards */

  async chooseReward(r: OdysseyReward): Promise<void> {
    if (this.busy() || this.itemChoice()) return;
    switch (r.kind) {
      case 'heal':
        this.healParty(Number(r.payload));
        break;
      case 'balls':
        this.balls.update((b) => b + Number(r.payload));
        break;
      case 'candy': {
        // The lowest-level member snacks first.
        const idx = this.party().reduce(
          (lo, m, i) => (m.level < this.party()[lo]!.level ? i : lo),
          0,
        );
        const run = this.generation;
        this.busy.set(true);
        try {
          await this.rebuildMember(
            idx,
            Math.min(LEVEL_CAP, this.party()[idx]!.level + Number(r.payload)),
          );
        } finally {
          if (run === this.generation) this.busy.set(false);
        }
        if (run !== this.generation) return;
        break;
      }
      case 'item': {
        this.rewards.set([]);
        // A full team picks the holder first; the march goes on afterwards.
        if (!this.offerItem(r.payload as ItemId, 'advance')) {
          this.persistRun('reward');
          return;
        }
        break;
      }
      case 'coins':
        this.addCoins(Number(r.payload));
        break;
    }
    this.rewards.set([]);
    this.afterReward();
  }

  /** A wandering trader camps beyond every fallen guardian; otherwise the next wave. */
  private afterReward(): void {
    if (this.spec()?.kind === 'boss') {
      this.shopOwned = this.relics();
      this.shop.set(generateOdysseyShop(this.wave(), this.seed, this.shopOwned));
      this.phase.set('shop');
      this.persistRun('shop');
      return;
    }
    this.nextWave();
  }

  /* ----------------------------------------------------------------- shop */

  buy(entry: OdysseyShopEntry): void {
    if (this.coins() < entry.cost || this.itemChoice()) return;
    this.coins.update((c) => c - entry.cost);
    this.shop.update((s) => s.filter((e) => e !== entry));
    switch (entry.kind) {
      case 'balls':
        this.balls.update((b) => b + Number(entry.payload));
        break;
      case 'heal':
        this.healParty(Number(entry.payload));
        break;
      case 'relic':
        this.addRelic(entry.payload as RelicId);
        break;
      case 'item':
        this.offerItem(entry.payload as ItemId, 'stay');
        break;
    }
    this.persistRun('shop');
  }

  leaveShop(): void {
    if (this.itemChoice()) return;
    this.shop.set([]);
    this.nextWave();
  }

  private addRelic(id: RelicId): void {
    const grant = grantRelic(this.relics(), id);
    if (grant.duplicate) {
      this.addCoins(grant.refund);
      this.setToast('Duplicate relic — the trader refunds {0} coins.', [grant.refund]);
      return;
    }
    this.relics.set([...grant.relics]);
    this.setToast('Relic gained: {0}', [tr(relicById(id)?.name ?? id)]);
  }

  /* ---------------------------------------------------------- held items */

  /**
   * Give an item to the first member without one. When the whole team already holds
   * something, the player picks whom to give it to (or sells it) — nothing is overwritten
   * silently. Returns true when the item was placed right away.
   */
  private offerItem(item: ItemId, then: OdysseyItemChoice['then']): boolean {
    const free = firstFreeHolder(this.party());
    if (free >= 0) {
      this.placeItem(free, item);
      return true;
    }
    this.itemChoice.set({ item, name: heldItemName(item), then });
    return false;
  }

  /** The player picked the holder for the pending item (their old item is swapped out). */
  chooseItemHolder(index: number): void {
    const choice = this.itemChoice();
    if (!choice || index < 0 || index >= this.party().length) return;
    this.itemChoice.set(null);
    this.placeItem(index, choice.item);
    if (choice.then === 'advance') this.afterReward();
    else this.persistRun('shop');
  }

  /** Keep the current items and sell the pending one for a few coins. */
  sellPendingItem(): void {
    const choice = this.itemChoice();
    if (!choice) return;
    this.itemChoice.set(null);
    this.addCoins(ITEM_SELL_VALUE);
    this.setToast('Sold {0} for coins.', [tr(choice.name)]);
    if (choice.then === 'advance') this.afterReward();
    else this.persistRun('shop');
  }

  private placeItem(index: number, item: ItemId): void {
    const { party, replaced } = giveItem(this.party(), index, item);
    this.party.set(party);
    const name = tr(titleCase(party[index]!.name));
    if (replaced) {
      this.setToast('{0} swapped {1} for {2}.', [
        name,
        tr(heldItemName(replaced)),
        tr(heldItemName(item)),
      ]);
    } else {
      this.setToast('{0} now holds {1}.', [name, tr(heldItemName(item))]);
    }
  }

  /** Heal everyone by `fraction` (heals revive the fainted too). */
  private healParty(fraction: number): void {
    this.hpFraction.set(healFractions(this.hpFraction(), fraction * healScale(this.pacts())));
  }

  private addCoins(n: number): void {
    const gain = coinsEarned(n, this.relics());
    if (gain > 0) this.coins.update((c) => c + gain);
  }

  private setToast(text: string | null, params: readonly unknown[] = []): void {
    this.toast.set(text);
    this.toastParams.set(params);
  }

  private setDaily(rec: DailyRunRecord): void {
    this.daily.set(rec);
    this.save.write(ODYSSEY_DAILY_KEY, rec);
  }

  /* --------------------------------------------------------------- growth */

  /**
   * Raise every member by `gain` levels (capped at 100), evolving those that qualify. The
   * members are rebuilt in parallel; evolutions are announced together in one toast.
   */
  private async levelUpTeam(gain: number): Promise<void> {
    const run = this.generation;
    const party = this.party();
    const results = await Promise.all(
      party.map((m) => this.rebuiltMember(m, Math.min(LEVEL_CAP, m.level + gain))),
    );
    if (run !== this.generation) return;
    this.party.set(party.map((m, i) => results[i]?.mon ?? m));
    for (const r of results) this.recordEvolution(r);
    // Nested messages, so every species name in the list is translated.
    const evolved = results.reduce<I18nText | null>((list, r) => {
      if (!r.evolvedTo) return list;
      const step = tr('{0} → {1}', [tr(titleCase(r.from)), tr(titleCase(r.evolvedTo.to))]);
      return list ? tr('{0}, {1}', [list, step]) : step;
    }, null);
    if (evolved) this.setToast('✨ Evolved: {0}', [evolved]);
  }

  /** Rebuild one member at `level` (keeping its item) — the candy reward. */
  private async rebuildMember(index: number, level: number): Promise<void> {
    const mon = this.party()[index];
    if (!mon) return;
    const run = this.generation;
    const r = await this.rebuiltMember(mon, level);
    if (run !== this.generation) return;
    this.party.set(this.party().map((m, i) => (i === index ? r.mon : m)));
    this.recordEvolution(r);
    if (r.evolvedTo)
      this.setToast(`✨ ${titleCase(mon.name)} evolved into ${titleCase(r.evolvedTo.to)}!`);
  }

  private recordEvolution({ evolvedTo }: Rebuilt): void {
    if (evolvedTo) recordProgress({ kind: 'evolve', to: evolvedTo.toId });
  }

  private async rebuiltMember(mon: Battler, level: number): Promise<Rebuilt> {
    const run = this.generation;
    let species = mon.name;
    let evolvedTo: Evolution | null = null;
    try {
      const evo = await this.evolutionFor(mon.name, level);
      if (evo) {
        species = evo.to;
        evolvedTo = evo;
      }
    } catch {
      /* stay unevolved */
    }
    // Abandoned meanwhile: skip the download, the caller drops the result.
    if (run !== this.generation) return { mon, from: mon.name, evolvedTo: null };
    try {
      const rebuilt = await this.battle.buildBattler(species, level);
      const kept = mon.item ? { ...rebuilt, item: mon.item } : rebuilt;
      return { mon: kept, from: mon.name, evolvedTo };
    } catch {
      // Keep the old build on network hiccups.
      return { mon, from: mon.name, evolvedTo: null };
    }
  }

  private async evolutionFor(species: string, level: number): Promise<Evolution | null> {
    const sp = await this.api.species(species);
    const chain = await this.api.evolutionChain(idFromUrl(sp.evolution_chain.url));
    return evolutionAt(levelUpEvolutions(chain), species, level);
  }

  /* ------------------------------------------------------------------ end */

  /** Forget everything still in flight. */
  private newGeneration(): void {
    this.generation++;
    this.settled = null;
    this.busy.set(false);
  }

  private endRun(): void {
    this.recordEnd();
    this.phase.set('lost');
  }

  /** Drop the save and book the run in the records (without changing the screen). */
  private recordEnd(): void {
    this.save.remove(RUN_KEY);
    this.savedRun.set(null);
    // A new personal best only when the previous best is beaten (a tie is not a record).
    this.newBest.set(this.wave() > this.meta().bestWave);
    this.meta.set(recordOdysseyRun(this.meta(), this.wave()));
    if (this.isDaily() && this.dailyDay) {
      this.setDaily(finishDailyRun(this.daily(), this.dailyDay, this.wave()));
    }
    this.itemChoice.set(null);
  }

  abandon(): void {
    if (this.phase() === 'hub' || this.phase() === 'starter') {
      this.newGeneration();
      this.phase.set('hub');
      return;
    }
    // A lost fight that was already recorded must not be recorded again.
    if (this.settled && !this.settled.won) {
      this.continueAfterFight();
      return;
    }
    if (this.phase() === 'lost') return;
    this.newGeneration();
    this.setup.set(null);
    this.endRun();
  }

  backToHub(): void {
    this.newGeneration();
    this.phase.set('hub');
    this.spec.set(null);
    this.setup.set(null);
  }
}
