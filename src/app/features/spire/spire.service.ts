import { Injectable, computed, inject, signal } from '@angular/core';
import { AttemptCounter, SeededRng } from '../../core/utils/rng';
import type { Battler, ItemId } from '../../game/engine';
import { HELD_ITEMS, omenRules } from '../../game/engine';
import { fuseBattlers } from '../../game/fusion/fusion';
import {
  LEVEL_CAP,
  TOTAL_FLOORS,
  applyRelicsToTeam,
  generateFloorChoices,
  generateRewards,
  generateShop,
  loadMeta,
  recordChimeraWin,
  recordRun,
  relicById,
  type FoeSpec,
  type RelicId,
  type RewardOption,
  type RunPhase,
  type ShopEntry,
  type SpireMeta,
  type SpireNode,
} from '../../game/spire';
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
import { parseSpireRun, type SpireRunSnapshot } from '../../game/run/run-snapshot';
import { healScale, sanitizePacts, type PactId } from '../../game/run/pacts';
import { RUN_RULESET, aceLast, spireBossScript } from '../../game/run/run-rules';
import { SealStore } from '../pacts/seal.store';
import { dailyKey } from '../../game/daily/daily';
import { tr } from '../../core/i18n/i18n-params';
import { titleCase } from '../../core/ui/format';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { CollectionService } from '../../core/collection/collection.service';
import { DayPayStore } from '../../core/economy/day-pay.store';
import { SaveService } from '../../core/storage/save.service';
import { DailyService } from '../battle/daily.service';
import type { MatchOutcome, PlayerMatchSetup } from '../../game/tournament';

const PLAYER_LEVEL = 65;
const PARTY_CAP = 6;
const DRAFT_POOL = 6;
const DEX_MAX = 1025;
const RUN_KEY = 'spire:run';
/** The daily climb's own record (one counted attempt per day). */
export const SPIRE_DAILY_KEY = 'spire:daily';
/** Coins a recruit that could not be fetched turns into. */
const RECRUIT_FALLBACK_COINS = 60;

/** What an ended climb paid: only the best climb of the day counts. */
export interface ClimbPayout {
  /** Coins held when the climb ended. */
  readonly held: number;
  /** Coins really added to the wallet. */
  readonly kept: number;
  /** The best climb paid today, this one included. */
  readonly best: number;
}

/** Display name of a held item. */
function itemName(id: ItemId): string {
  return HELD_ITEMS.find((i) => i.id === id)?.name ?? id;
}

/** A held item waiting for its holder (the whole party already holds something). */
export interface ItemChoice {
  readonly item: ItemId;
  readonly name: string;
  /** What happens once it is placed: the floor ends ('advance') or the shop stays open. */
  readonly then: 'advance' | 'stay';
}

/**
 * Ascension Spire run orchestration: a seeded climb of {@link TOTAL_FLOORS}
 * floors. The party persists with carried HP (no full heal — fainted members stay down
 * until a rest, a heal reward or a shop restore), the player drafts rewards and relics,
 * spends coins in shops, and the deepened battle engine powers every fight via the shared
 * match component. Meta-progression is persisted.
 *
 * The run is snapshotted at every stage of a floor. A fight is marked in progress when it
 * starts, so leaving or reloading mid-fight counts as a loss — no free retries, not even on
 * the daily seed. Daily climbs (ascension 0, one counted attempt per day) keep their own
 * record.
 */
@Injectable({ providedIn: 'root' })
export class SpireService {
  private readonly battle = inject(BattlerFactory);
  private readonly save = inject(SaveService);
  private readonly dailyClock = inject(DailyService);
  private readonly collection = inject(CollectionService);
  private readonly seals = inject(SealStore);
  private readonly dayPay = inject(DayPayStore);

  readonly phase = signal<RunPhase>('setup');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly floor = signal(0);
  readonly coins = signal(0);
  readonly relics = signal<RelicId[]>([]);
  readonly meta = signal<SpireMeta>(loadMeta());
  /** Our last write of {@link meta} failed, so memory is newer than storage. */
  private metaUnsaved = false;
  /** What the last ended climb paid (null before the first one). */
  readonly payout = signal<ClimbPayout | null>(null);
  /** A saved run — offered as "Continue run". */
  readonly savedRun = signal<SpireRunSnapshot | null>(parseSpireRun(this.save.read(RUN_KEY, null)));
  /** The daily climb's record (today's attempt, best, streak). */
  readonly daily = signal<DailyRunRecord>(
    this.save.read(SPIRE_DAILY_KEY, parseDailyRun(null), (v) => parseDailyRun(v)),
  );
  /** Today's daily climb is still available. */
  readonly dailyAvailable = computed(() =>
    // DailyService.today is a signal-backed day key that refreshes past UTC midnight.
    canStartDailyRun(this.daily(), this.dailyClock.today),
  );
  /** The running climb is today's daily. */
  readonly isDaily = signal(false);
  /** Ascension tier of the running climb (daily climbs are always 0). */
  readonly ascension = signal(0);
  /** The run has boss phases and omens (false for runs saved before they existed). */
  readonly phased = signal(false);
  /** Pacts sworn for the running climb. */
  readonly pacts = signal<readonly PactId[]>([]);

  readonly draftPool = signal<Battler[]>([]);
  readonly choices = signal<SpireNode[]>([]);
  readonly rewards = signal<RewardOption[]>([]);
  readonly shop = signal<ShopEntry[]>([]);
  readonly setup = signal<PlayerMatchSetup | null>(null);
  /** English source text plus its `{0}` parameters (the template translates it). */
  readonly toast = signal<string | null>(null);
  readonly toastParams = signal<readonly unknown[]>([]);
  /** A held item waiting for the player to pick its holder. */
  readonly itemChoice = signal<ItemChoice | null>(null);

  /** Party members + carried HP fraction (0..1). */
  private readonly party = signal<Battler[]>([]);
  private readonly hpFraction = signal<number[]>([]);
  private seed = '';
  private dailyDay: string | null = null;
  private pendingNode: SpireNode | null = null;
  /** The relic-boosted team built for the active fight (for HP read-back). */
  private activeTeam: Battler[] = [];
  /**
   * Bumped whenever the current run is replaced or ends early. Every async step remembers it
   * and drops its result when it changed, so an abandoned run can never come back.
   */
  private generation = 0;
  /** The outcome of the fight on screen, once it is settled (saved) but not yet continued. */
  private settled: { readonly won: boolean; readonly kind: SpireNode['type'] } | null = null;
  /** Relics owned when the open shop was stocked (the stock is regenerated from them). */
  private shopOwned: RelicId[] = [];
  /** The fused ace of a chimera boss fight — recruitable once beaten. */
  private pendingChimera: Battler | null = null;
  /** Recruits built while the reward draft is shown (dex → battler). */
  private readonly recruitCache = new Map<number, Battler>();
  private readonly attempts = new AttemptCounter();

  readonly relicList = computed(() =>
    this.relics()
      .map((id) => relicById(id))
      .filter((r) => !!r),
  );
  readonly partyView = computed(() =>
    this.party().map((m, i) => ({ mon: m, hpPct: Math.round((this.hpFraction()[i] ?? 0) * 100) })),
  );
  /** The party as it stands (for the held-item picker). */
  readonly partyMembers = this.party.asReadonly();
  readonly totalFloors = TOTAL_FLOORS;

  /** Average party level — the foe curve is centred on it. */
  private partyLevel(): number {
    const p = this.party();
    if (!p.length) return PLAYER_LEVEL;
    return Math.round(p.reduce((s, m) => s + m.level, 0) / p.length);
  }

  /* --------------------------------------------------------------- setup */

  /**
   * Prepare a new climb (draft pool). A daily climb uses today's shared seed at ascension 0
   * and books today's single counted attempt right away. A saved run must be given up first
   * ({@link abandonSavedRun}).
   */
  async newRun(daily = false): Promise<void> {
    if (daily) {
      const today = dailyKey();
      if (!canStartDailyRun(this.daily(), today)) {
        this.error.set('Today’s daily climb is done — come back tomorrow.');
        return;
      }
      // The day's single attempt is booked in confirmStarters — a failed draft download or
      // backing out of the draft does not spend it.
      this.dailyDay = today;
      this.seed = `spire-daily-${today}`;
      this.ascension.set(0);
    } else {
      this.dailyDay = null;
      this.seed = `spire-${Math.floor(Math.random() * 1e9)}`;
      this.ascension.set(this.meta().ascension);
    }
    const run = this.newGeneration();
    this.isDaily.set(daily);
    this.phased.set(true);
    this.pacts.set([]);
    this.attempts.reset();
    this.phase.set('setup');
    this.busy.set(true);
    this.error.set(null);
    try {
      const rng = new SeededRng(`${this.seed}-draft`);
      const ids = new Set<number>();
      while (ids.size < DRAFT_POOL) ids.add(rng.int(1, DEX_MAX));
      const pool = await Promise.all(
        [...ids].map((id) => this.battle.buildBattler(id, PLAYER_LEVEL)),
      );
      if (run !== this.generation) return;
      this.draftPool.set(pool);
    } catch {
      if (run === this.generation) this.error.set('Could not prepare the spire. Try again.');
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }

  confirmStarters(picks: Battler[], pacts: readonly PactId[] = []): void {
    if (picks.length === 0) return;
    if (this.isDaily() && this.dailyDay) {
      if (!canStartDailyRun(this.daily(), this.dailyDay)) {
        this.error.set('Today’s daily climb is done — come back tomorrow.');
        return;
      }
      this.setDaily(startDailyRun(this.daily(), this.dailyDay));
    }
    this.pacts.set(this.isDaily() ? [] : sanitizePacts(pacts));
    this.party.set(picks.slice(0, 3));
    this.hpFraction.set(this.party().map(() => 1));
    this.coins.set(0);
    this.relics.set([]);
    this.floor.set(0);
    this.setToast(null);
    this.itemChoice.set(null);
    this.advanceFloor();
  }

  /* ---------------------------------------------------------------- map */

  private advanceFloor(): void {
    this.pendingChimera = null;
    this.pendingNode = null;
    this.recruitCache.clear();
    const next = this.floor() + 1;
    if (next > TOTAL_FLOORS) {
      this.endRun(true);
      return;
    }
    this.floor.set(next);
    this.choices.set(
      generateFloorChoices(
        next,
        this.seed,
        this.ascension(),
        this.partyLevel(),
        this.phased() ? { pacts: this.pacts() } : undefined,
      ),
    );
    this.phase.set('map');
    this.persistRun('map');
  }

  /**
   * Pick up the saved run where it stood. A fight that was in progress when the page was
   * left counts as lost (the climb ends); a won fight resumes on its reward draft.
   */
  resumeRun(): void {
    const run = this.savedRun();
    if (!run) return;
    this.newGeneration();
    this.seed = run.seed;
    this.party.set(run.party);
    this.hpFraction.set(run.hpFraction);
    this.coins.set(run.coins);
    this.relics.set(run.relics);
    this.floor.set(run.floor);
    this.choices.set(run.choices);
    this.phased.set(run.ruleset === RUN_RULESET);
    this.pacts.set(run.pacts ?? []);
    this.isDaily.set(!!run.isDaily);
    this.dailyDay = run.isDaily ? (run.dailyKey ?? dailyKey()) : null;
    this.ascension.set(run.isDaily ? 0 : (run.ascension ?? this.meta().ascension));
    this.pendingChimera = run.chimera ?? null;
    this.pendingNode = null;
    this.recruitCache.clear();
    this.itemChoice.set(
      run.pendingItem ? { ...run.pendingItem, name: itemName(run.pendingItem.item) } : null,
    );
    this.setup.set(null);
    this.setToast(null);
    this.error.set(null);
    if (run.stage === 'battle') {
      // Leaving mid-fight is a loss, never a free retry.
      this.endRun(false);
      this.setToast('You left the fight — it counts as a loss.');
      return;
    }
    if (run.stage === 'reward') {
      if (run.pendingItem) {
        // The reward was already taken: only its holder is still open.
        this.rewards.set([]);
        this.phase.set('reward');
        return;
      }
      this.offerRewards(run.rewardFor ?? 'battle');
      return;
    }
    if (run.stage === 'shop') {
      this.shopOwned = run.shopOwned ?? run.relics;
      const fresh = generateShop(run.floor, run.seed, this.shopOwned);
      const left = new Set((run.shopStock ?? []).map((p) => String(p)));
      this.shop.set(run.shopStock ? fresh.filter((e) => left.has(String(e.payload))) : fresh);
      this.phase.set('shop');
      return;
    }
    this.phase.set('map');
  }

  /** Give up the saved run (recorded as a loss, today's daily attempt included). */
  abandonSavedRun(): void {
    const run = this.savedRun();
    if (!run) return;
    this.newGeneration();
    this.bookRun(run.floor, run.coins, false, run.isDaily ? (run.dailyKey ?? dailyKey()) : null);
  }

  /**
   * A fight the player walked away from (the screen was left mid-battle) counts as lost.
   * Call when the Spire screen opens.
   */
  settleAbandonedFight(): void {
    if (this.phase() !== 'battle' || !this.setup()) return;
    // The fight was already over: carry on as if "Continue" had been pressed.
    if (this.settled) {
      this.continueAfterFight();
      return;
    }
    this.setup.set(null);
    this.endRun(false);
    this.setToast('You left the fight — it counts as a loss.');
  }

  private persistRun(stage: NonNullable<SpireRunSnapshot['stage']>, rewardFor?: SpireNode['type']) {
    const pending = this.itemChoice();
    const snapshot: SpireRunSnapshot = {
      seed: this.seed,
      floor: this.floor(),
      coins: this.coins(),
      relics: this.relics(),
      party: this.party(),
      hpFraction: this.hpFraction(),
      choices: this.choices(),
      stage,
      ...(this.phased() ? { ruleset: RUN_RULESET } : {}),
      ...(this.pacts().length ? { pacts: [...this.pacts()] } : {}),
      ...(rewardFor === 'battle' || rewardFor === 'elite' || rewardFor === 'boss'
        ? { rewardFor }
        : {}),
      isDaily: this.isDaily(),
      ...(this.dailyDay ? { dailyKey: this.dailyDay } : {}),
      ascension: this.ascension(),
      ...(stage === 'reward' && this.pendingChimera ? { chimera: this.pendingChimera } : {}),
      ...(stage === 'shop'
        ? { shopStock: this.shop().map((e) => e.payload), shopOwned: this.shopOwned }
        : {}),
      ...(pending ? { pendingItem: { item: pending.item, then: pending.then } } : {}),
    };
    this.save.write(RUN_KEY, snapshot);
    this.savedRun.set(snapshot);
  }

  private clearSavedRun(): void {
    this.save.remove(RUN_KEY);
    this.savedRun.set(null);
  }

  async chooseNode(node: SpireNode): Promise<void> {
    if (this.busy()) return;
    this.toast.set(null);
    switch (node.type) {
      case 'battle':
      case 'elite':
      case 'boss':
        await this.startBattle(node);
        break;
      case 'rest':
        this.healParty(0.5);
        this.setToast('Your party rests and recovers.');
        this.advanceFloor();
        break;
      case 'treasure':
        this.grantTreasure();
        this.advanceFloor();
        break;
      case 'event':
        this.runEvent();
        this.advanceFloor();
        break;
      case 'shop':
        this.shopOwned = this.relics();
        this.shop.set(generateShop(this.floor(), this.seed, this.shopOwned));
        this.phase.set('shop');
        this.persistRun('shop');
        break;
    }
  }

  /* -------------------------------------------------------------- battle */

  private async startBattle(node: SpireNode): Promise<void> {
    const foeSpec = node.foe!;
    const run = this.generation;
    this.busy.set(true);
    this.error.set(null);
    try {
      let foeTeam = await this.buildFoe(foeSpec);
      if (run !== this.generation) return;
      const boss =
        this.phased() && foeSpec.boss
          ? spireBossScript(this.seed, this.floor(), !!foeSpec.fusion)
          : undefined;
      // The phase belongs to the last Pokémon sent out; a chimera already is the last one.
      if (boss && !foeSpec.fusion) foeTeam = aceLast(foeTeam);
      this.settled = null;
      // A pact's extra levels make the fight harder, never the recruit stronger.
      const chimera =
        foeSpec.fusion && foeSpec.baseLevel !== undefined
          ? await this.buildChimera(foeSpec.fusion, foeSpec.baseLevel)
          : foeSpec.fusion
            ? (foeTeam[foeTeam.length - 1] ?? null)
            : null;
      if (run !== this.generation) return;
      this.pendingChimera = chimera;
      const playerTeam = applyRelicsToTeam(this.party(), this.relics());
      this.activeTeam = playerTeam;
      const player = playerTrainer(playerTeam, true, 'Climber');
      const foeTitle = foeSpec.fusion
        ? 'Chimera Keeper'
        : foeSpec.boss
          ? 'Floor Guardian'
          : foeSpec.elite
            ? 'Elite Climber'
            : 'Challenger';
      const foe = runFoe(foeSpec.name, foeTitle, foeTeam, foeSpec.boss);
      const matchId = `spire-${this.floor()}`;
      this.pendingNode = node;
      const foeAce = this.pendingChimera
        ? `"Behold ${this.pendingChimera.name} — my forbidden splice!"`
        : undefined;
      this.setup.set(
        runMatchSetup({
          matchId,
          player,
          foe,
          aiTier: foeSpec.aiTier,
          // Fainted members stay fainted (0 HP) until healed.
          playerStartHp: startHpFor(playerTeam, this.hpFraction()),
          foeAce,
          seed: this.attempts.nextSeed(matchId, this.seed),
          rules: foeSpec.omen ? omenRules(foeSpec.omen) : undefined,
          boss,
          teraLocked: this.pacts().includes('unlit-crystal'),
          noSwitch: this.pacts().includes('no-retreat'),
        }),
      );
      this.phase.set('battle');
      // The fight is on: leaving or reloading before it ends counts as a loss.
      this.persistRun('battle');
    } catch {
      if (run !== this.generation) return;
      this.error.set('The challenger never showed. Try the floor again.');
      this.phase.set('map');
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
    // Read carried HP back as fractions of the (relic-boosted) max HP; members that were
    // not in this fight keep their fraction.
    this.hpFraction.set(
      readBackHp(this.activeTeam, outcome.playerFinalHp, this.hpFraction(), this.party().length),
    );
    const kind = this.pendingNode?.type ?? 'battle';
    this.settled = { won: outcome.playerWon, kind };
    if (!outcome.playerWon) {
      this.recordEnd(false);
      return;
    }
    const boss = kind === 'boss';
    const elite = kind === 'elite';
    const base = 25 + this.floor() * 6 + (boss ? 80 : elite ? 30 : 0);
    this.addCoins(base);
    if (boss) this.seals.earn('spire', this.pacts(), this.floor());
    if (this.pendingChimera) {
      this.updateMeta(recordChimeraWin);
      this.addCoins(60);
    }
    this.persistRun('reward', kind);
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
    if (settled.won) this.offerRewards(settled.kind);
    else this.phase.set('lost');
  }

  /**
   * Show the reward draft of a won fight (rebuilt deterministically on resume). Elite wins
   * always include a relic; a beaten chimera can be tamed; recruits get their names.
   */
  private offerRewards(kind: SpireNode['type']): void {
    const party = this.party().map((m) => m.id);
    let rewards = generateRewards(this.floor(), `${this.seed}-r${this.floor()}`, this.relics(), {
      guaranteeRelic: kind === 'elite',
      exclude: party,
    });
    if (this.pendingChimera) {
      // A beaten chimera can be tamed — the rarest draft in the Spire.
      rewards = [
        {
          kind: 'chimera',
          label: `Tame ${this.pendingChimera.name}`,
          icon: 'flask-conical',
          blurb: 'The defeated chimera joins your party.',
          payload: 0,
        },
        ...rewards,
      ];
    }
    this.rewards.set(rewards);
    this.phase.set('reward');
    this.persistRun('reward', kind);
    void this.nameRecruits();
  }

  /** Build the recruit offers now: the draft names the species and picking it is instant. */
  private async nameRecruits(): Promise<void> {
    const run = this.generation;
    for (const option of this.rewards()) {
      if (option.kind !== 'mon') continue;
      const dex = Number(option.payload);
      try {
        const mon = await this.recruitBattler(dex);
        if (run !== this.generation) return;
        const named = {
          ...option,
          label: `Recruit ${titleCase(mon.name)}`,
          blurb: 'Add it to your party.',
        };
        this.rewards.update((list) => list.map((o) => (o === option ? named : o)));
      } catch {
        if (run !== this.generation) return;
        // Unreachable recruit: the option turns into its coin value right away.
        const coins: RewardOption = {
          kind: 'coins',
          label: 'Coin Pouch',
          icon: 'gem',
          blurb: 'A handful of coins.',
          payload: RECRUIT_FALLBACK_COINS,
        };
        this.rewards.update((list) => list.map((o) => (o === option ? coins : o)));
      }
    }
  }

  /* -------------------------------------------------------------- rewards */

  /**
   * Take a reward. A recruit is fully added (and saved) before the next floor starts; a
   * held item for a full party waits for the player to choose its holder.
   */
  chooseReward(option: RewardOption): Promise<void> {
    if (this.busy() || this.itemChoice()) return Promise.resolve();
    if (option.kind === 'mon') return this.takeRecruit(Number(option.payload));
    const waitForHolder = this.applyReward(option);
    this.rewards.set([]);
    if (waitForHolder) this.persistRun('reward', this.savedRun()?.rewardFor);
    else this.advanceFloor();
    return Promise.resolve();
  }

  skipReward(): void {
    if (this.busy() || this.itemChoice()) return;
    this.rewards.set([]);
    this.advanceFloor();
  }

  /** A recruit joins (and is saved) before the next floor starts; a lost one pays coins. */
  private async takeRecruit(dex: number): Promise<void> {
    const run = this.generation;
    this.busy.set(true);
    try {
      const joined = await this.recruit(dex);
      if (run !== this.generation) return;
      if (!joined) {
        this.addCoins(RECRUIT_FALLBACK_COINS);
        this.setToast('The recruit got lost on the way — you get coins instead.');
      }
      this.rewards.set([]);
      this.advanceFloor();
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }

  /** Apply a non-recruit reward; true when a held item still needs its holder. */
  private applyReward(option: RewardOption): boolean {
    switch (option.kind) {
      case 'coins':
        this.addCoins(Number(option.payload));
        return false;
      case 'heal':
        this.healParty(Number(option.payload));
        return false;
      case 'relic':
        this.addRelic(option.payload as RelicId);
        return false;
      case 'item':
        return !this.offerItem(option.payload as ItemId, 'advance');
      case 'chimera':
        this.recruitChimera();
        return false;
      case 'mon':
        return false;
    }
  }

  /* ---------------------------------------------------------- held items */

  /**
   * Give an item to the first member without one. When the whole party already holds
   * something, the player picks whom to give it to (or sells it) — nothing is overwritten
   * silently. Returns true when the item was placed right away.
   */
  private offerItem(item: ItemId, then: ItemChoice['then']): boolean {
    const free = firstFreeHolder(this.party());
    if (free >= 0) {
      this.placeItem(free, item);
      return true;
    }
    this.itemChoice.set({ item, name: itemName(item), then });
    return false;
  }

  /** The player picked the holder for the pending item (their old item is swapped out). */
  chooseItemHolder(index: number): void {
    const choice = this.itemChoice();
    if (!choice || index < 0 || index >= this.party().length) return;
    this.itemChoice.set(null);
    this.placeItem(index, choice.item);
    if (choice.then === 'advance') this.advanceFloor();
    else this.persistRun('shop');
  }

  /** Keep the current items and sell the pending one for a few coins. */
  sellPendingItem(): void {
    const choice = this.itemChoice();
    if (!choice) return;
    this.itemChoice.set(null);
    this.addCoins(ITEM_SELL_VALUE);
    this.setToast('Sold {0} for coins.', [tr(choice.name)]);
    if (choice.then === 'advance') this.advanceFloor();
    else this.persistRun('shop');
  }

  private placeItem(index: number, item: ItemId): void {
    const { party, replaced } = giveItem(this.party(), index, item);
    this.party.set(party);
    const name = tr(titleCase(party[index]!.name));
    if (replaced) {
      this.setToast('{0} swapped {1} for {2}.', [name, tr(itemName(replaced)), tr(itemName(item))]);
    } else {
      this.setToast('{0} now holds {1}.', [name, tr(itemName(item))]);
    }
  }

  /* ----------------------------------------------------------------- shop */

  /** Buy a shop entry; a failed recruit refunds its price. */
  buy(entry: ShopEntry): Promise<void> {
    if (this.busy() || this.coins() < entry.cost || this.itemChoice()) return Promise.resolve();
    this.coins.update((c) => c - entry.cost);
    // Mark as bought by removing from the stock.
    this.shop.update((s) => s.filter((e) => e !== entry));
    switch (entry.kind) {
      case 'item':
        this.offerItem(entry.payload as ItemId, 'stay');
        break;
      case 'relic':
        this.addRelic(entry.payload as RelicId);
        break;
      case 'heal':
        this.healParty(Number(entry.payload));
        break;
      case 'mon':
        // Saved once the recruit has arrived (or was refunded).
        return this.buyRecruit(entry);
    }
    this.persistRun('shop');
    return Promise.resolve();
  }

  private async buyRecruit(entry: ShopEntry): Promise<void> {
    const run = this.generation;
    this.busy.set(true);
    try {
      const joined = await this.recruit(Number(entry.payload));
      if (run !== this.generation) return;
      if (!joined) {
        this.coins.update((c) => c + entry.cost);
        this.setToast('The recruit got lost on the way — coins refunded.');
      }
      this.persistRun('shop');
    } finally {
      if (run === this.generation) this.busy.set(false);
    }
  }

  leaveShop(): void {
    if (this.busy() || this.itemChoice()) return;
    this.shop.set([]);
    this.advanceFloor();
  }

  /* --------------------------------------------------------------- abandon */

  abandon(): void {
    // A lost fight that was already recorded must not be recorded again.
    if (this.settled && !this.settled.won) {
      this.continueAfterFight();
      return;
    }
    if (
      this.phase() === 'battle' ||
      this.phase() === 'map' ||
      this.phase() === 'reward' ||
      this.phase() === 'shop'
    ) {
      this.newGeneration();
      this.setup.set(null);
      this.itemChoice.set(null);
      this.endRun(false);
    } else {
      this.newGeneration();
      this.phase.set('setup');
    }
  }

  backToHub(): void {
    this.newGeneration();
    this.phase.set('setup');
    this.draftPool.set([]);
    this.error.set(null);
  }

  /* --------------------------------------------------------------- helpers */

  /** Forget everything still in flight; returns the new generation. */
  private newGeneration(): number {
    this.settled = null;
    this.busy.set(false);
    return ++this.generation;
  }

  private endRun(cleared: boolean): void {
    this.recordEnd(cleared);
    this.phase.set(cleared ? 'won' : 'lost');
  }

  /** Book the running climb as ended (without changing the screen). */
  private recordEnd(cleared: boolean): void {
    this.bookRun(this.floor(), this.coins(), cleared, this.isDaily() ? this.dailyDay : null);
  }

  /**
   * The one place where a climb ends: drop the save, pay the coins and write the records.
   * Free and daily climbs share the day's best, and the day of the ending counts.
   */
  private bookRun(floor: number, coins: number, cleared: boolean, dailyDay: string | null): void {
    this.clearSavedRun();
    const kept = this.dayPay.claim('spire', coins);
    this.updateMeta((meta) => recordRun(meta, floor, kept, cleared));
    this.payout.set({ held: coins, kept, best: this.dayPay.paidToday('spire') });
    if (dailyDay) this.setDaily(finishDailyRun(this.daily(), dailyDay, floor));
  }

  /** Change the records on top of what is stored now: another tab may have added to them. */
  private updateMeta(change: (meta: SpireMeta) => SpireMeta): void {
    const next = change(this.metaUnsaved ? this.meta() : loadMeta());
    const stored = loadMeta();
    this.metaUnsaved = stored.runs !== next.runs || stored.chimeraWins !== next.chimeraWins;
    this.meta.set(next);
  }

  private setDaily(rec: DailyRunRecord): void {
    this.daily.set(rec);
    this.save.write(SPIRE_DAILY_KEY, rec);
  }

  private setToast(text: string | null, params: readonly unknown[] = []): void {
    this.toast.set(text);
    this.toastParams.set(params);
  }

  /** Heal everyone by `fraction` (rests, potions and restores revive the fainted too). */
  private healParty(fraction: number): void {
    this.hpFraction.set(healFractions(this.hpFraction(), fraction * healScale(this.pacts())));
  }

  private addCoins(n: number): void {
    const gain = coinsEarned(n, this.relics());
    if (gain > 0) this.coins.update((c) => c + gain);
  }

  private addRelic(id: RelicId): void {
    const grant = grantRelic(this.relics(), id);
    if (grant.duplicate) {
      this.addCoins(grant.refund); // duplicate relic refunds a little
      this.setToast('You already own {0} — it was turned into coins.', [
        tr(relicById(id)?.name ?? id),
      ]);
      return;
    }
    this.relics.set([...grant.relics]);
    this.setToast('Relic gained: {0}', [tr(relicById(id)?.name ?? id)]);
  }

  /** Add the beaten chimera boss ace to the party, fully healed and itemless. */
  private recruitChimera(): void {
    const chimera = this.pendingChimera;
    this.pendingChimera = null;
    if (!chimera) return;
    if (this.party().length >= PARTY_CAP) {
      this.addCoins(90);
      this.setToast('Party full — the chimera dissolves into coins.');
      return;
    }
    this.party.set([...this.party(), { ...chimera, item: undefined }]);
    this.hpFraction.set([...this.hpFraction(), 1]);
    this.setToast('{0} was tamed and joined your party!', [tr(chimera.name)]);
  }

  /**
   * Add a recruit (built when the draft was shown, or now). A full party turns it into
   * coins. Resolves false when the Pokémon could not be fetched.
   */
  private async recruit(dex: number): Promise<boolean> {
    const run = this.generation;
    if (this.party().length >= PARTY_CAP) {
      this.addCoins(60);
      this.setToast('Party full — recruit converted to coins.');
      return true;
    }
    try {
      const mon = await this.recruitBattler(dex);
      // The run moved on while loading: the caller drops the result.
      if (run !== this.generation) return false;
      this.party.set([...this.party(), mon]);
      this.hpFraction.set([...this.hpFraction(), 1]);
      this.collection.register(mon.id, { source: 'spire' });
      this.setToast('{0} joined your party!', [tr(titleCase(mon.name))]);
      return true;
    } catch {
      return false;
    }
  }

  /** A recruit's battler, built once per reward draft. */
  private async recruitBattler(dex: number): Promise<Battler> {
    const cached = this.recruitCache.get(dex);
    if (cached) return cached;
    const mon = await this.battle.buildBattler(dex, PLAYER_LEVEL);
    this.recruitCache.set(dex, mon);
    return mon;
  }

  private grantTreasure(): void {
    const rng = new SeededRng(`treasure-${this.seed}-${this.floor()}`);
    this.addCoins(40 + this.floor() * 8);
    const chest: RelicId[] = [
      'lucky-coin',
      'leftovers-aura',
      'swift-feather',
      'guardian-shell',
      'focus-charm',
    ];
    const relics = chest.filter((r) => !this.relics().includes(r));
    // Every treasure relic owned already: the chest holds extra coins instead.
    if (!relics.length) {
      this.addCoins(40);
      this.setToast('You find a cache of coins.');
      return;
    }
    this.addRelic(rng.pick(relics));
  }

  private runEvent(): void {
    const rng = new SeededRng(`event-${this.seed}-${this.floor()}`);
    const roll = rng.int(0, 2);
    if (roll === 0) {
      this.healParty(0.35);
      this.setToast('A hidden spring restores your party.');
    } else if (roll === 1) {
      this.addCoins(60);
      this.setToast('You find a cache of coins.');
    } else {
      const item = rng.pick<ItemId>(['leftovers', 'sitrus-berry', 'life-orb', 'choice-scarf']);
      const free = firstFreeHolder(this.party());
      if (free >= 0) {
        this.placeItem(free, item);
        this.setToast('A wandering merchant gifts {0} to {1}.', [
          tr(itemName(item)),
          tr(titleCase(this.party()[free]!.name)),
        ]);
      } else {
        // Nobody has a free hand: the merchant pays for it instead of taking someone's item.
        this.addCoins(ITEM_SELL_VALUE);
        this.setToast('A wandering merchant leaves you some coins.');
      }
    }
  }

  private async buildFoe(spec: FoeSpec): Promise<Battler[]> {
    // All or nothing: a failed download must never shrink the foe team (the caller retries).
    const built = await Promise.all(
      spec.species.map((id) => this.battle.buildBattler(id, spec.level)),
    );
    const team = built
      // Elite foes carry held items on their first members.
      .map((b, i) => (spec.items?.[i] ? { ...b, item: spec.items[i] } : b));
    if (spec.fusion) team.push(await this.buildChimera(spec.fusion, spec.level));
    if (!team.length) throw new Error('no foe');
    return team;
  }

  /** The keeper's ace: both donors are built two levels hot (never past 100), then spliced. */
  private async buildChimera(
    fusion: NonNullable<FoeSpec['fusion']>,
    foeLevel: number,
  ): Promise<Battler> {
    const level = Math.min(LEVEL_CAP, foeLevel + 2);
    const [head, body] = await Promise.all([
      this.battle.buildBattler(fusion.head, level),
      this.battle.buildBattler(fusion.body, level),
    ]);
    return fuseBattlers(head, body);
  }
}
