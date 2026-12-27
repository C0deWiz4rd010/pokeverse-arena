/**
 * Trainer profile model: the aggregate progression snapshot drawn from every
 * game system, plus a pure achievements catalogue evaluated against it. Kept
 * framework-free and testable.
 */
import type { IconName } from '../ui/icon/icons.data';

/** Identity the player can edit. */
export interface TrainerIdentity {
  readonly name: string;
  readonly title: string;
}

export const DEFAULT_IDENTITY: TrainerIdentity = { name: 'Trainer', title: 'Rising Challenger' };

/** Snapshot aggregated from every system: arena, tournaments, spire, adventure, world, contest. */
export interface ProfileState {
  readonly badges: number;
  readonly totalBadges: number;
  readonly arenaChampion: boolean;
  readonly bestDepth: number;
  readonly spireClears: number;
  readonly ascension: number;
  readonly tournamentWins: number;
  readonly tournamentRuns: number;
  /** Wallet coins ever earned; buying something does not lower them. */
  readonly coins: number;
  /** Wallet coins left to spend. */
  readonly balance: number;
  /** Adventure (RPG) gym badges earned. */
  readonly adventureBadges: number;
  /** Pokémon caught in the Adventure. */
  readonly adventureCaught: number;
  /** Species registered in the World Explorer dex. */
  readonly worldCaught: number;
  /** Shiny catches from World expeditions. */
  readonly shinyCaught: number;
  /** Contest ribbons collected (of 5). */
  readonly contestRibbons: number;
  /** Head-to-head record against your tournament rival. */
  readonly rivalWins: number;
  readonly rivalLosses: number;
  /** Crystal-ball champion calls that hit. */
  readonly pickemHits: number;
  /** Daily Challenge: live consecutive-day win streak and all-time best. */
  readonly dailyStreak: number;
  readonly dailyBest: number;
  /** Odyssey roguelike: furthest wave reached and species unlocked as starters. */
  readonly odysseyBestWave: number;
  readonly odysseyUnlocked: number;
  /** Fusions registered in the Fusion Dex. */
  readonly fusionsRegistered: number;
  /** Most Adventure gym badges held on any single Nuzlocke save. */
  readonly nuzlockeBadges: number;
  /** Secret chimera bosses defeated in the Ascension Spire. */
  readonly chimeraWins: number;
  /** Pokédex favourites (♥). */
  readonly favorites: number;
  /** Daybook: best streak of filled pages, pages with 400 and bridges crossed in three steps. */
  readonly daybookBest: number;
  readonly daybookPerfect: number;
  readonly daybookShortBridges: number;
  /** Safari: most points in one run, areas with every species caught, runs with a star and no scare. */
  readonly safariBest: number;
  readonly safariComplete: number;
  readonly safariCalm: number;
  /** Dex Poker: a combo of five of one color, runs won with one type for all cards, best hand. */
  readonly pokerFive: boolean;
  readonly pokerPure: number;
  readonly pokerBestHand: number;
  /** Hatchery: longest chain of a move in one run, big orders with 31 in the wished value or without a tip. */
  readonly hatcheryChain: number;
  readonly hatcheryBigClean: number;
  /** Rift Hunter: runs won, with how many different Pokémon, and the risk level at which one was won. */
  readonly riftWins: number;
  readonly riftHeroes: number;
  readonly riftRisk: number;
  /** Best Stat Showdown streak. */
  readonly showdownBest: number;
  /** Best Who's That Pokémon? streak. */
  readonly whosThatBest: number;
  /** Members in the Team Builder roster. */
  readonly teamSize: number;
}

/** How far a counter-based achievement is ("37 / 50"). */
export interface AchievementProgress {
  readonly cur: number;
  readonly target: number;
}

export interface Achievement {
  readonly id: string;
  readonly name: string;
  readonly desc: string;
  readonly icon: IconName;
  readonly test: (s: ProfileState) => boolean;
  /** Counter behind the achievement, for a progress bar while it is locked. */
  readonly progress?: (s: ProfileState) => AchievementProgress;
}

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-badge',
    name: 'First Steps',
    desc: 'Earn your first gym badge.',
    icon: 'shield-check',
    test: (s) => s.badges >= 1,
  },
  {
    id: 'half-badges',
    name: 'Halfway There',
    desc: 'Earn 9 gym badges.',
    icon: 'shield-half',
    test: (s) => s.badges >= 9,
  },
  {
    id: 'all-badges',
    name: 'Badge Master',
    desc: 'Earn all 18 gym badges.',
    icon: 'shield',
    test: (s) => s.badges >= s.totalBadges && s.totalBadges > 0,
  },
  {
    id: 'champion',
    name: 'Arena Champion',
    desc: 'Conquer the Champion Gauntlet.',
    icon: 'crown',
    test: (s) => s.arenaChampion,
  },
  {
    id: 'tour-win',
    name: 'Cup Winner',
    desc: 'Win a tournament.',
    icon: 'trophy',
    test: (s) => s.tournamentWins >= 1,
  },
  {
    id: 'tour-veteran',
    name: 'Circuit Veteran',
    desc: 'Enter 10 tournaments.',
    icon: 'clipboard-list',
    test: (s) => s.tournamentRuns >= 10,
  },
  {
    id: 'spire-climb',
    name: 'Spire Climber',
    desc: 'Reach floor 8 of the Spire.',
    icon: 'mountain',
    test: (s) => s.bestDepth >= 8,
  },
  {
    id: 'spire-clear',
    name: 'Summit Reached',
    desc: 'Clear the Ascension Spire.',
    icon: 'mountain-snow',
    test: (s) => s.spireClears >= 1,
  },
  {
    id: 'ascendant',
    name: 'Ascendant',
    desc: 'Reach ascension tier 3.',
    icon: 'star',
    test: (s) => s.ascension >= 3,
  },
  {
    id: 'wealthy',
    name: 'Well Funded',
    desc: 'Earn 1000 coins across all modes.',
    icon: 'gem',
    test: (s) => s.coins >= 1000,
  },
  {
    id: 'adv-badge',
    name: 'Trail Blazer',
    desc: 'Earn a gym badge in the Adventure.',
    icon: 'map',
    test: (s) => s.adventureBadges >= 1,
  },
  {
    id: 'adv-catcher',
    name: 'Field Researcher',
    desc: 'Catch 10 Pokémon in the Adventure.',
    icon: 'map-pin',
    test: (s) => s.adventureCaught >= 10,
  },
  {
    id: 'world-50',
    name: 'Registrar',
    desc: 'Register 50 species in the World Dex.',
    icon: 'book',
    test: (s) => s.worldCaught >= 50,
  },
  {
    id: 'shiny-one',
    name: 'Shiny Hunter',
    desc: 'Catch a shiny on a World expedition.',
    icon: 'sparkles',
    test: (s) => s.shinyCaught >= 1,
  },
  {
    id: 'ribbon-one',
    name: 'Stage Debut',
    desc: 'Win a contest ribbon.',
    icon: 'wand-sparkles',
    test: (s) => s.contestRibbons >= 1,
  },
  {
    id: 'ribbon-all',
    name: 'Ribbon Royalty',
    desc: 'Collect all five contest ribbons.',
    icon: 'heart',
    test: (s) => s.contestRibbons >= 5,
  },
  {
    id: 'rival-lead',
    name: 'Rival Slayer',
    desc: 'Lead your rival head-to-head by 3.',
    icon: 'zap',
    test: (s) => s.rivalWins >= s.rivalLosses + 3,
  },
  {
    id: 'oracle',
    name: 'Crystal Oracle',
    desc: 'Hit a crystal-ball champion call.',
    icon: 'dices',
    test: (s) => s.pickemHits >= 1,
  },
  {
    id: 'daily-3',
    name: 'On Fire',
    desc: 'Reach a 3-day Daily Challenge streak.',
    icon: 'flame',
    test: (s) => s.dailyBest >= 3,
  },
  {
    id: 'daily-7',
    name: 'Eternal Flame',
    desc: 'Reach a 7-day Daily Challenge streak.',
    icon: 'sun',
    test: (s) => s.dailyBest >= 7,
  },
  {
    id: 'daybook-week',
    name: 'Full Week',
    desc: 'Fill the Daybook 7 days in a row.',
    icon: 'flame',
    test: (s) => s.daybookBest >= 7,
  },
  {
    id: 'daybook-perfect',
    name: 'Perfect Page',
    desc: 'Score 400 in the Daybook.',
    icon: 'star',
    test: (s) => s.daybookPerfect >= 1,
  },
  {
    id: 'daybook-bridge',
    name: 'Straight Across',
    desc: 'Cross a Daybook bridge in 3 steps.',
    icon: 'map',
    test: (s) => s.daybookShortBridges >= 1,
  },
  counter({
    id: 'safari-1000',
    name: 'Full Backpack',
    desc: 'Score 1000 points in one Safari expedition.',
    icon: 'trophy',
    get: (s) => s.safariBest,
    target: 1000,
  }),
  {
    id: 'safari-area',
    name: 'Every Last One',
    desc: 'Catch every species of a Safari area.',
    icon: 'book',
    test: (s) => s.safariComplete >= 1,
  },
  counter({
    id: 'safari-calm',
    name: 'Quiet Feet',
    desc: 'Finish 10 Safari expeditions with at least one star and no scare.',
    icon: 'feather',
    get: (s) => s.safariCalm,
    target: 10,
  }),
  {
    id: 'poker-five',
    name: 'Five of a Color',
    desc: 'Play a combo of 5 cards of one color in Dex Poker.',
    icon: 'copy',
    test: (s) => s.pokerFive,
  },
  {
    id: 'poker-pure',
    name: 'One True Type',
    desc: 'Win Dex Poker with a deck whose cards all share one type.',
    icon: 'crown',
    test: (s) => s.pokerPure >= 1,
  },
  counter({
    id: 'poker-5000',
    name: 'Jackpot Hand',
    desc: 'Score 5000 points with one hand in Dex Poker.',
    icon: 'gem',
    get: (s) => s.pokerBestHand,
    target: 5000,
  }),
  counter({
    id: 'hatchery-chain',
    name: 'First Breeding Chain',
    // Not "through 3 species": the chain also grows on the way back into a line it has left.
    desc: 'Reach a chain of 3 in the Hatchery. It grows when a move is passed on to another species.',
    icon: 'dna',
    get: (s) => s.hatcheryChain,
    target: 3,
  }),
  counter({
    id: 'hatchery-chain-4',
    name: 'Long Breeding Chain',
    desc: 'Reach a chain of 4 in the Hatchery. It grows when a move is passed on to another species.',
    icon: 'egg',
    get: (s) => s.hatcheryChain,
    target: 4,
  }),
  {
    id: 'hatchery-big',
    name: 'Perfect Handover',
    desc: 'Do the big Hatchery order without a tip, or with 31 in the value the client wishes for.',
    icon: 'crown',
    test: (s) => s.hatcheryBigClean >= 1,
  },
  {
    id: 'rift-win',
    name: 'Rift Closed',
    desc: 'Win a run in Rift Hunter, a free one or the Daily Run.',
    icon: 'swords',
    test: (s) => s.riftWins >= 1,
  },
  counter({
    id: 'rift-six',
    name: 'Six Rift Hunters',
    desc: 'Win runs in Rift Hunter with 6 different Pokémon.',
    icon: 'gem',
    get: (s) => s.riftHeroes,
    target: 6,
  }),
  {
    id: 'rift-risk',
    name: 'Risk Taker',
    desc: 'Win a run in Rift Hunter at risk level 3 or higher.',
    icon: 'flame',
    test: (s) => s.riftRisk >= 3,
  },
  {
    id: 'odyssey-10',
    name: 'Wayfarer',
    desc: 'Reach wave 10 of the Odyssey.',
    icon: 'map-pin',
    test: (s) => s.odysseyBestWave >= 10,
  },
  {
    id: 'odyssey-30',
    name: 'Endless Marcher',
    desc: 'Reach wave 30 of the Odyssey.',
    icon: 'mountain-snow',
    test: (s) => s.odysseyBestWave >= 30,
  },
  {
    id: 'odyssey-roster',
    name: 'Roster Builder',
    desc: 'Unlock 12 Odyssey starters.',
    icon: 'egg',
    test: (s) => s.odysseyUnlocked >= 12,
  },
  {
    id: 'fusion-first',
    name: 'Mad Scientist',
    desc: 'Register your first fusion in the Fusion Dex.',
    icon: 'flask-conical',
    test: (s) => s.fusionsRegistered >= 1,
  },
  {
    id: 'fusion-10',
    name: 'Gene Weaver',
    desc: 'Register 10 fusions in the Fusion Dex.',
    icon: 'brain',
    test: (s) => s.fusionsRegistered >= 10,
  },
  {
    id: 'nuz-survivor',
    name: 'Survivor',
    desc: 'Earn a gym badge on a Nuzlocke run.',
    icon: 'skull',
    test: (s) => s.nuzlockeBadges >= 1,
  },
  {
    id: 'nuz-iron',
    name: 'Iron Grit',
    desc: 'Hold all four Adventure badges on a single Nuzlocke run.',
    icon: 'mountain-snow',
    test: (s) => s.nuzlockeBadges >= 4,
  },
  {
    id: 'chimera-slayer',
    name: 'Chimera Slayer',
    desc: 'Defeat a secret chimera boss in the Spire.',
    icon: 'flask-conical',
    test: (s) => s.chimeraWins >= 1,
  },
  {
    id: 'chimera-hunter',
    name: 'Myth Hunter',
    desc: 'Defeat 3 secret chimera bosses.',
    icon: 'crown',
    test: (s) => s.chimeraWins >= 3,
  },
  /* ---- reference features: Pokédex, Team Builder, mini-games ---- */
  counter({
    id: 'dex-collector',
    name: 'Collector',
    desc: 'Mark 25 Pokémon as favourites in the Pokédex.',
    icon: 'heart',
    get: (s) => s.favorites,
    target: 25,
  }),
  counter({
    id: 'full-squad',
    name: 'Squad Goals',
    desc: 'Build a full team of six in the Team Builder.',
    icon: 'wrench',
    get: (s) => s.teamSize,
    target: 6,
  }),
  counter({
    id: 'showdown-10',
    name: 'Stat Savant',
    desc: 'Reach a 10-round streak in Stat Showdown.',
    icon: 'dices',
    get: (s) => s.showdownBest,
    target: 10,
  }),
  counter({
    id: 'whos-that-10',
    name: 'Sharp Eye',
    desc: 'Name 10 silhouettes in a row in Who’s That Pokémon?',
    icon: 'search',
    get: (s) => s.whosThatBest,
    target: 10,
  }),
];

/** An achievement that unlocks when a counter reaches `target` (and shows its progress). */
function counter(def: {
  id: string;
  name: string;
  desc: string;
  icon: IconName;
  get: (s: ProfileState) => number;
  target: number;
}): Achievement {
  return {
    id: def.id,
    name: def.name,
    desc: def.desc,
    icon: def.icon,
    test: (s) => def.get(s) >= def.target,
    progress: (s) => ({ cur: def.get(s), target: def.target }),
  };
}

/** Progress counters for the counter-based achievements defined above as plain tests. */
const PROGRESS: Readonly<Record<string, (s: ProfileState) => AchievementProgress>> = {
  'half-badges': (s) => ({ cur: s.badges, target: 9 }),
  'all-badges': (s) => ({ cur: s.badges, target: s.totalBadges }),
  'tour-veteran': (s) => ({ cur: s.tournamentRuns, target: 10 }),
  'spire-climb': (s) => ({ cur: s.bestDepth, target: 8 }),
  ascendant: (s) => ({ cur: s.ascension, target: 3 }),
  wealthy: (s) => ({ cur: s.coins, target: 1000 }),
  'adv-catcher': (s) => ({ cur: s.adventureCaught, target: 10 }),
  'world-50': (s) => ({ cur: s.worldCaught, target: 50 }),
  'ribbon-all': (s) => ({ cur: s.contestRibbons, target: 5 }),
  'daily-3': (s) => ({ cur: s.dailyBest, target: 3 }),
  'daily-7': (s) => ({ cur: s.dailyBest, target: 7 }),
  'daybook-week': (s) => ({ cur: s.daybookBest, target: 7 }),
  'odyssey-10': (s) => ({ cur: s.odysseyBestWave, target: 10 }),
  'odyssey-30': (s) => ({ cur: s.odysseyBestWave, target: 30 }),
  'odyssey-roster': (s) => ({ cur: s.odysseyUnlocked, target: 12 }),
  'fusion-10': (s) => ({ cur: s.fusionsRegistered, target: 10 }),
  'nuz-iron': (s) => ({ cur: s.nuzlockeBadges, target: 4 }),
  'chimera-hunter': (s) => ({ cur: s.chimeraWins, target: 3 }),
};

export interface AchievementView {
  readonly achievement: Achievement;
  readonly unlocked: boolean;
  /** Counter progress (capped at the target) for counter-based achievements. */
  readonly progress?: AchievementProgress;
}

/** The counter behind an achievement, capped at its target (undefined for yes/no ones). */
export function achievementProgress(
  achievement: Achievement,
  state: ProfileState,
): AchievementProgress | undefined {
  const fn = achievement.progress ?? PROGRESS[achievement.id];
  if (!fn) return undefined;
  const { cur, target } = fn(state);
  return { cur: Math.max(0, Math.min(cur, target)), target };
}

/**
 * Evaluate every achievement against `state`. Ids in `earned` stay unlocked even when their
 * test no longer passes (a lost streak, a coin balance that dropped): earning is permanent.
 */
export function evaluateAchievements(
  state: ProfileState,
  earned: ReadonlySet<string> = new Set(),
): AchievementView[] {
  return ACHIEVEMENTS.map((achievement) => {
    const progress = achievementProgress(achievement, state);
    return {
      achievement,
      unlocked: earned.has(achievement.id) || achievement.test(state),
      ...(progress ? { progress } : {}),
    };
  });
}

export function unlockedCount(state: ProfileState): number {
  return ACHIEVEMENTS.reduce((n, a) => n + (a.test(state) ? 1 : 0), 0);
}

/** Ordered rank tiers and the minimum progression score to reach each. */
export interface RankTier {
  readonly name: string;
  readonly min: number;
}
export const RANK_TIERS: readonly RankTier[] = [
  { name: 'Rookie', min: 0 },
  { name: 'Adept', min: 3 },
  { name: 'Veteran', min: 8 },
  { name: 'Elite', min: 16 },
  { name: 'Legend', min: 25 },
];

/** Weighted progression score that drives the rank ladder. */
export function progressScore(state: ProfileState): number {
  return (
    state.badges +
    state.tournamentWins * 2 +
    state.spireClears * 3 +
    (state.arenaChampion ? 5 : 0) +
    state.adventureBadges * 2 +
    state.contestRibbons +
    state.pickemHits +
    Math.floor(state.odysseyBestWave / 10)
  );
}

/** A simple rank title derived from total progression, used for flavour. */
export function rankFor(state: ProfileState): string {
  const score = progressScore(state);
  let rank = RANK_TIERS[0]!.name;
  for (const tier of RANK_TIERS) if (score >= tier.min) rank = tier.name;
  return rank;
}

export interface RankProgress {
  readonly rank: string;
  /** Next tier's name, or null when already at the top. */
  readonly next: string | null;
  readonly score: number;
  /** Score floor of the current tier and ceiling (next tier's min, or null). */
  readonly floor: number;
  readonly ceil: number | null;
  /** Points still needed to reach the next tier (0 when maxed). */
  readonly toNext: number;
  /** Progress through the current tier toward the next, 0–100. */
  readonly pct: number;
}

/** Rich rank state: current tier, the next one, and progress toward it. */
export function rankProgress(state: ProfileState): RankProgress {
  const score = progressScore(state);
  let i = 0;
  for (let t = 0; t < RANK_TIERS.length; t++) if (score >= RANK_TIERS[t]!.min) i = t;
  const current = RANK_TIERS[i]!;
  const next = i < RANK_TIERS.length - 1 ? RANK_TIERS[i + 1] : null;
  const floor = current.min;
  const ceil = next ? next.min : null;
  const toNext = next ? Math.max(0, next.min - score) : 0;
  const pct = next ? Math.min(100, Math.round(((score - floor) / (next.min - floor)) * 100)) : 100;
  return { rank: current.name, next: next?.name ?? null, score, floor, ceil, toNext, pct };
}
