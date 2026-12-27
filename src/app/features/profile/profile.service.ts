import { Injectable, computed, inject, signal } from '@angular/core';
import { SaveService } from '../../core/storage/save.service';
import {
  ACHIEVEMENTS,
  DEFAULT_IDENTITY,
  evaluateAchievements,
  rankFor,
  rankProgress,
  type ProfileState,
  type TrainerIdentity,
} from '../../core/models/profile';
import { LEADER_LADDER } from '../../game/arena/gym-leaders';
import {
  EMPTY_DAILY,
  asDailyRecord,
  currentStreak,
  dailyKey,
  type DailyRecord,
} from '../../game/daily/daily';
import {
  asArrayOf,
  asBoolean,
  asCount,
  asIdList,
  asString,
  asStringList,
  isRecord,
  withDefaults,
  type Guard,
} from '../../core/storage/guards';

/** Storage key of the permanent "earned achievements" set. */
export const EARNED_KEY = 'achievements:seen';

/** Longest trainer name the identity form accepts (the Trainer Card fits it). */
export const MAX_TRAINER_NAME = 20;
export const MAX_TRAINER_TITLE = 40;

const asIdentity = withDefaults<TrainerIdentity>(DEFAULT_IDENTITY, {
  name: asString(MAX_TRAINER_NAME),
  title: asString(MAX_TRAINER_TITLE),
});

/** The few RPG save facts the profile shows: list lengths and the Nuzlocke flag. */
interface RpgPeek {
  readonly badges: number;
  readonly caught: number;
  readonly nuzlocke: boolean;
}
const asRpgPeek: Guard<RpgPeek> = (v) =>
  isRecord(v)
    ? {
        badges: Array.isArray(v['badges']) ? v['badges'].length : 0,
        caught: Array.isArray(v['caught']) ? v['caught'].length : 0,
        nuzlocke: !!v['nuzlocke'],
      }
    : undefined;
import { DAYBOOK_META_KEY, EMPTY_META, asDaybookMeta } from '../../game/modes/daybook/meta';
import {
  HATCHERY_META_KEY,
  NO_HATCHERY_FACTS,
  asHatcheryFacts,
} from '../../game/modes/hatchery/facts';
import { NO_POKER_FACTS, POKER_META_KEY, asPokerFacts } from '../../game/modes/poker/facts';
import { NO_SAFARI_FACTS, SAFARI_META_KEY, asSafariFacts } from '../../game/modes/safari/facts';
import { NO_RIFT_FACTS, RIFT_META_KEY, asRiftFacts } from '../../game/rift/facts';
import { loadOdysseyMeta } from '../../game/odyssey/odyssey';
import { readWallet } from '../../game/run/wallet';
import { CONTEST_CATEGORIES, ribbonsIn } from '../../game/contest/contest';
import { loadMeta } from '../../game/spire';
import { loadLifetime, loadRival } from '../../game/tournament';

/**
 * Aggregates progression from every system (arena badges/champion/coins, spire
 * meta, tournament history) into one Trainer profile, and persists the player's
 * editable identity. This is the single read-side of the progression backbone.
 */
@Injectable({ providedIn: 'root' })
export class ProfileService {
  private readonly save = inject(SaveService);

  readonly identity = signal<TrainerIdentity>(
    this.save.read('profile:identity', DEFAULT_IDENTITY, asIdentity),
  );
  readonly state = signal<ProfileState>(this.readState());
  /** Achievement ids ever unlocked — permanent, even when their test stops passing. */
  readonly earned = signal<ReadonlySet<string>>(
    new Set(this.save.read<string[]>(EARNED_KEY, [], asStringList)),
  );

  readonly achievements = computed(() => evaluateAchievements(this.state(), this.earned()));
  readonly unlocked = computed(() => this.achievements().filter((a) => a.unlocked).length);
  readonly totalAchievements = ACHIEVEMENTS.length;
  /** Achievement completion as a 0–100 percentage. */
  readonly completion = computed(() =>
    Math.round((this.unlocked() / this.totalAchievements) * 100),
  );
  readonly rank = computed(() => rankFor(this.state()));
  /** Rank ladder progress toward the next tier. */
  readonly progress = computed(() => rankProgress(this.state()));

  /** Re-read aggregate progression (call when entering the profile page). */
  refresh(): void {
    this.state.set(this.readState());
  }

  /** Persist the earned set (the achievement watcher calls this when something new unlocks). */
  recordEarned(ids: readonly string[]): void {
    this.earned.set(new Set(ids));
    this.save.write(EARNED_KEY, [...ids]);
  }

  setIdentity(name: string, title: string): void {
    const identity: TrainerIdentity = {
      name: name.trim().slice(0, MAX_TRAINER_NAME) || DEFAULT_IDENTITY.name,
      title: title.trim().slice(0, MAX_TRAINER_TITLE) || DEFAULT_IDENTITY.title,
    };
    this.identity.set(identity);
    this.save.write('profile:identity', identity);
  }

  private readState(): ProfileState {
    const badges = this.save.read<string[]>('arena:badges', [], asStringList).length;
    const arenaChampion = this.save.read<boolean>('arena:champion', false, asBoolean);

    const meta = loadMeta();
    // Lifetime totals live in their own monotonic store (the history keeps only 30 runs),
    // so cups won, prizes and the rank they feed never go down.
    const lifetime = loadLifetime();
    const tournamentWins = lifetime.titles;
    const pickemHits = lifetime.pickemHits;
    // One wallet: Arena rewards, Spire banking, tournament prizes and mode rewards.
    const wallet = readWallet(this.save);

    // Adventure (RPG), World Explorer, Contest Hall and the tournament rival. The RPG save is
    // only peeked at here (its owner validates it fully), so only list lengths are read.
    const rpg = this.save.read<RpgPeek | null>('rpg:save', null, asRpgPeek);
    // Nuzlocke progress may live in any of the three RPG slots — take the best.
    const nuzlockeBadges = ['rpg:save', 'rpg:save:2', 'rpg:save:3']
      .map((k) => this.save.read<RpgPeek | null>(k, null, asRpgPeek))
      .filter((g) => !!g?.nuzlocke)
      .reduce((best, g) => Math.max(best, g?.badges ?? 0), 0);
    const worldCaught = this.save.read<number[]>('world:caught', [], asIdList).length;
    const shinyCaught = this.save.read<number[]>('world:shiny', [], asIdList).length;
    // Ribbons are won per category and rank now (5 × 4); the profile counts the categories
    // with at least one ribbon, matching its "x / 5" mastery and the ribbon achievements.
    const ribbonSet = new Set(this.save.read<string[]>('contest:ribbons', [], asStringList));
    const contestRibbons = CONTEST_CATEGORIES.filter((c) => ribbonsIn(ribbonSet, c.key) > 0).length;
    const rival = loadRival();
    const daily = this.save.read<DailyRecord>('daily:record', EMPTY_DAILY, asDailyRecord);
    const odyssey = loadOdysseyMeta();
    const daybook = this.save.read(DAYBOOK_META_KEY, EMPTY_META, asDaybookMeta);
    const safari = this.save.read(SAFARI_META_KEY, NO_SAFARI_FACTS, asSafariFacts);
    const poker = this.save.read(POKER_META_KEY, NO_POKER_FACTS, asPokerFacts);
    const hatchery = this.save.read(HATCHERY_META_KEY, NO_HATCHERY_FACTS, asHatcheryFacts);
    const rift = this.save.read(RIFT_META_KEY, NO_RIFT_FACTS, asRiftFacts);
    const fusionsRegistered = this.save.read<unknown[]>(
      'fusion:dex',
      [],
      asArrayOf((x) => x),
    ).length;
    // Reference features: Pokédex favourites, the Team Builder roster and the mini-games.
    const favorites = this.save.read<number[]>('pokedex:favorites', [], asIdList).length;
    const teamSize = this.save.read<unknown[]>(
      'team-builder:roster',
      [],
      asArrayOf((x) => x),
    ).length;
    const showdownBest = this.save.read<number>('showdown-best', 0, asCount);
    const whosThatBest = this.save.read<number>('whos-that:best', 0, asCount);

    return {
      badges,
      totalBadges: LEADER_LADDER.length,
      arenaChampion,
      bestDepth: meta.bestDepth,
      spireClears: meta.clears,
      ascension: meta.ascension,
      tournamentWins,
      tournamentRuns: lifetime.runs,
      coins: wallet.total,
      balance: wallet.balance,
      adventureBadges: rpg?.badges ?? 0,
      adventureCaught: rpg?.caught ?? 0,
      worldCaught,
      shinyCaught,
      contestRibbons,
      rivalWins: rival.playerWins,
      rivalLosses: rival.rivalWins,
      pickemHits,
      dailyStreak: currentStreak(daily, dailyKey()),
      dailyBest: daily.best,
      odysseyBestWave: odyssey.bestWave,
      odysseyUnlocked: odyssey.unlocked.length,
      fusionsRegistered,
      nuzlockeBadges,
      chimeraWins: meta.chimeraWins,
      favorites,
      daybookBest: daybook.best,
      daybookPerfect: daybook.perfect,
      daybookShortBridges: daybook.shortBridges,
      safariBest: safari.best,
      safariComplete: safari.complete,
      safariCalm: safari.calm,
      pokerFive: poker.five,
      pokerPure: poker.pure,
      pokerBestHand: poker.bestHand,
      hatcheryChain: hatchery.chain,
      hatcheryBigClean: hatchery.bigClean,
      riftWins: rift.wins,
      riftHeroes: rift.heroes,
      riftRisk: rift.risk,
      showdownBest,
      whosThatBest,
      teamSize,
    };
  }
}
