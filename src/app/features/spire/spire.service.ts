import { Injectable, computed, inject, signal } from '@angular/core';
import { AttemptCounter, SeededRng } from '../../core/utils/rng';
import type { Battler, ItemId } from '../../game/engine';
import { HELD_ITEMS } from '../../game/engine';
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
import { dailyKey } from '../../game/daily/daily';
import { BattlerFactory } from '../../core/battle/battler-factory';
import { CollectionService } from '../../core/collection/collection.service';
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

  readonly phase = signal<RunPhase>('setup');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);

  readonly floor = signal(0);
  readonly coins = signal(0);
  readonly relics = signal<RelicId[]>([]);
  readonly meta = signal<SpireMeta>(loadMeta());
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

  readonly draftPool = signal<Battler[]>([]);
  readonly choices = signal<SpireNode[]>([]);
  readonly rewards = signal<RewardOption[]>([]);
  readonly shop = signal<ShopEntry[]>([]);
  readonly setup = signal<PlayerMatchSetup | null>(null);
  /** English source text plus its `{0}` parameters (the template translates it). */
  readonly toast = signal<string | null>(null);
  readonly toastParams = signal<readonly (string | number)[]>([]);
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
    this.isDaily.set(daily);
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
      this.draftPool.set(pool);
    } catch {
      this.error.set('Could not prepare the spire. Try again.');
    } finally {
      this.busy.set(false);
    }
  }

  confirmStarters(picks: Battler[]): void {
    if (picks.length === 0) return;
    if (this.isDaily() && this.dailyDay) {
      if (!canStartDailyRun(this.daily(), this.dailyDay)) {
        this.error.set('Today’s daily climb is done — come back tomorrow.');
        return;
      }
      this.setDaily(startDailyRun(this.daily(), this.dailyDay));
    }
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
    this.choices.set(generateFloorChoices(next, this.seed, this.ascension(), this.partyLevel()));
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
    this.seed = run.seed;
    this.party.set(run.party);
    this.hpFraction.set(run.hpFraction);
    this.coins.set(run.coins);
    this.relics.set(run.relics);
    this.floor.set(run.floor);
    this.choices.set(run.choices);
    this.isDaily.set(!!run.isDaily);
    this.dailyDay = run.isDaily ? (run.dailyKey ?? dailyKey()) : null;
    this.ascension.set(run.isDaily ? 0 : (run.ascension ?? this.meta().ascension));
    this.pendingChimera = null;
    this.pendingNode = null;
    this.recruitCache.clear();
    this.itemChoice.set(null);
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
      this.offerRewards(run.rewardFor ?? 'battle', false);
      return;
    }
    this.phase.set('map');
  }

  /** Give up the saved run (recorded as a loss, today's daily attempt included). */
  abandonSavedRun(): void {
    const run = this.savedRun();
    if (!run) return;
    this.meta.set(recordRun(this.meta(), run.floor, run.coins, false));
    if (run.isDaily) {
      this.setDaily(finishDailyRun(this.daily(), run.dailyKey ?? dailyKey(), run.floor));
    }
    this.clearSavedRun();
  }

  /**
   * A fight the player walked away from (the screen was left mid-battle) counts as lost.
   * Call when the Spire screen opens.
   */
  settleAbandonedFight(): void {
    if (this.phase() !== 'battle' || !this.setup()) return;
    this.setup.set(null);
    this.endRun(false);
    this.setToast('You left the fight — it counts as a loss.');
  }

  private persistRun(stage: 'map' | 'battle' | 'reward', rewardFor?: SpireNode['type']): void {
    const snapshot: SpireRunSnapshot = {
      seed: this.seed,
      floor: this.floor(),
      coins: this.coins(),
      relics: this.relics(),
      party: this.party(),
      hpFraction: this.hpFraction(),
      choices: this.choices(),
      stage,
      ...(rewardFor === 'battle' || rewardFor === 'elite' || rewardFor === 'boss'
        ? { rewardFor }
        : {}),
      isDaily: this.isDaily(),
      ...(this.dailyDay ? { dailyKey: this.dailyDay } : {}),
      ascension: this.ascension(),
    };
    this.save.write(RUN_KEY, snapshot);
    this.savedRun.set(snapshot);
  }

  private clearSavedRun(): void {
    this.save.remove(RUN_KEY);
    this.savedRun.set(null);
  }

  async chooseNode(node: SpireNode): Promise<void> {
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
        this.shop.set(generateShop(this.floor(), this.seed, this.relics()));
        this.phase.set('shop');
        break;
    }
  }

  /* -------------------------------------------------------------- battle */

  private async startBattle(node: SpireNode): Promise<void> {
    const foeSpec = node.foe!;
    this.busy.set(true);
    this.error.set(null);
    try {
      const foeTeam = await this.buildFoe(foeSpec);
      this.pendingChimera = foeSpec.fusion ? (foeTeam[foeTeam.length - 1] ?? null) : null;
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
        }),
      );
      this.phase.set('battle');
      // The fight is on: leaving or reloading before it ends counts as a loss.
      this.persistRun('battle');
    } catch {
      this.error.set('The challenger never showed. Try the floor again.');
      this.phase.set('map');
    } finally {
      this.busy.set(false);
    }
  }

  onBattleFinished(outcome: MatchOutcome): void {
    this.setup.set(null);
    // Read carried HP back as fractions of the (relic-boosted) max HP; members that were
    // not in this fight keep their fraction.
    this.hpFraction.set(
      readBackHp(this.activeTeam, outcome.playerFinalHp, this.hpFraction(), this.party().length),
    );
    if (!outcome.playerWon) {
      this.endRun(false);
      return;
    }
    const kind = this.pendingNode?.type ?? 'battle';
    const boss = kind === 'boss';
    const elite = kind === 'elite';
    const base = 25 + this.floor() * 6 + (boss ? 80 : elite ? 30 : 0);
    this.addCoins(base);
    if (this.pendingChimera) {
      this.meta.set(recordChimeraWin(this.meta()));
      this.addCoins(60);
    }
    this.offerRewards(kind, true);
  }

  /**
   * Show the reward draft of a won fight (rebuilt deterministically on resume). Elite wins
   * always include a relic; a beaten chimera can be tamed; recruits get their names.
   */
  private offerRewards(kind: SpireNode['type'], fresh: boolean): void {
    const party = this.party().map((m) => m.id);
    let rewards = generateRewards(this.floor(), `${this.seed}-r${this.floor()}`, this.relics(), {
      guaranteeRelic: kind === 'elite',
      exclude: party,
    });
    if (fresh && this.pendingChimera) {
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
    for (const option of this.rewards()) {
      if (option.kind !== 'mon') continue;
      const dex = Number(option.payload);
      try {
        const mon = await this.recruitBattler(dex);
        const named = { ...option, label: `Recruit ${mon.name}`, blurb: 'Add it to your party.' };
        this.rewards.update((list) => list.map((o) => (o === option ? named : o)));
      } catch {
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
    if (!waitForHolder) this.advanceFloor();
    return Promise.resolve();
  }

  skipReward(): void {
    if (this.busy() || this.itemChoice()) return;
    this.rewards.set([]);
    this.advanceFloor();
  }

  /** A recruit joins (and is saved) before the next floor starts; a lost one pays coins. */
  private async takeRecruit(dex: number): Promise<void> {
    this.busy.set(true);
    try {
      if (!(await this.recruit(dex))) {
        this.addCoins(RECRUIT_FALLBACK_COINS);
        this.setToast('The recruit got lost on the way — you get coins instead.');
      }
      this.rewards.set([]);
      this.advanceFloor();
    } finally {
      this.busy.set(false);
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
  }

  /** Keep the current items and sell the pending one for a few coins. */
  sellPendingItem(): void {
    const choice = this.itemChoice();
    if (!choice) return;
    this.itemChoice.set(null);
    this.addCoins(ITEM_SELL_VALUE);
    this.setToast('Sold {0} for coins.', [choice.name]);
    if (choice.then === 'advance') this.advanceFloor();
  }

  private placeItem(index: number, item: ItemId): void {
    const { party, replaced } = giveItem(this.party(), index, item);
    this.party.set(party);
    const name = party[index]!.name;
    if (replaced) {
      this.setToast('{0} swapped {1} for {2}.', [name, itemName(replaced), itemName(item)]);
    } else {
      this.setToast('{0} now holds {1}.', [name, itemName(item)]);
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
        return this.buyRecruit(entry);
    }
    return Promise.resolve();
  }

  private async buyRecruit(entry: ShopEntry): Promise<void> {
    this.busy.set(true);
    try {
      if (!(await this.recruit(Number(entry.payload)))) {
        this.coins.update((c) => c + entry.cost);
        this.setToast('The recruit got lost on the way — coins refunded.');
      }
    } finally {
      this.busy.set(false);
    }
  }

  leaveShop(): void {
    if (this.itemChoice()) return;
    this.shop.set([]);
    this.advanceFloor();
  }

  /* --------------------------------------------------------------- abandon */

  abandon(): void {
    if (
      this.phase() === 'battle' ||
      this.phase() === 'map' ||
      this.phase() === 'reward' ||
      this.phase() === 'shop'
    ) {
      this.setup.set(null);
      this.itemChoice.set(null);
      this.endRun(false);
    } else {
      this.phase.set('setup');
    }
  }

  backToHub(): void {
    this.phase.set('setup');
    this.draftPool.set([]);
    this.error.set(null);
  }

  /* --------------------------------------------------------------- helpers */

  private endRun(cleared: boolean): void {
    this.clearSavedRun();
    this.meta.set(recordRun(this.meta(), this.floor(), this.coins(), cleared));
    if (this.isDaily() && this.dailyDay) {
      this.setDaily(finishDailyRun(this.daily(), this.dailyDay, this.floor()));
    }
    this.phase.set(cleared ? 'won' : 'lost');
  }

  private setDaily(rec: DailyRunRecord): void {
    this.daily.set(rec);
    this.save.write(SPIRE_DAILY_KEY, rec);
  }

  private setToast(text: string | null, params: readonly (string | number)[] = []): void {
    this.toast.set(text);
    this.toastParams.set(params);
  }

  /** Heal everyone by `fraction` (rests, potions and restores revive the fainted too). */
  private healParty(fraction: number): void {
    this.hpFraction.set(healFractions(this.hpFraction(), fraction));
  }

  private addCoins(n: number): void {
    const gain = coinsEarned(n, this.relics());
    if (gain > 0) this.coins.update((c) => c + gain);
  }

  private addRelic(id: RelicId): void {
    const grant = grantRelic(this.relics(), id);
    if (grant.duplicate) {
      this.addCoins(grant.refund); // duplicate relic refunds a little
      this.setToast('You already own {0} — it was turned into coins.', [relicById(id)?.name ?? id]);
      return;
    }
    this.relics.set([...grant.relics]);
    this.setToast('Relic gained: {0}', [relicById(id)?.name ?? id]);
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
    this.setToast('{0} was tamed and joined your party!', [chimera.name]);
  }

  /**
   * Add a recruit (built when the draft was shown, or now). A full party turns it into
   * coins. Resolves false when the Pokémon could not be fetched.
   */
  private async recruit(dex: number): Promise<boolean> {
    if (this.party().length >= PARTY_CAP) {
      this.addCoins(60);
      this.setToast('Party full — recruit converted to coins.');
      return true;
    }
    try {
      const mon = await this.recruitBattler(dex);
      this.party.set([...this.party(), mon]);
      this.hpFraction.set([...this.hpFraction(), 1]);
      this.collection.register(mon.id, { source: 'spire' });
      this.setToast('{0} joined your party!', [mon.name]);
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
          itemName(item),
          this.party()[free]!.name,
        ]);
      } else {
        // Nobody has a free hand: the merchant pays for it instead of taking someone's item.
        this.addCoins(ITEM_SELL_VALUE);
        this.setToast('A wandering merchant leaves you some coins.');
      }
    }
  }

  private async buildFoe(spec: FoeSpec): Promise<Battler[]> {
    const built = await Promise.all(
      spec.species.map((id) => this.battle.buildBattler(id, spec.level).catch(() => null)),
    );
    const team = built
      .filter((b): b is Battler => b !== null)
      // Elite foes carry held items on their first members.
      .map((b, i) => (spec.items?.[i] ? { ...b, item: spec.items[i] } : b));
    if (spec.fusion) {
      // The keeper's ace: both donors are built two levels hot (never past 100), then spliced.
      const level = Math.min(LEVEL_CAP, spec.level + 2);
      const [head, body] = await Promise.all([
        this.battle.buildBattler(spec.fusion.head, level),
        this.battle.buildBattler(spec.fusion.body, level),
      ]);
      team.push(fuseBattlers(head, body));
    }
    if (!team.length) throw new Error('no foe');
    return team;
  }
}
