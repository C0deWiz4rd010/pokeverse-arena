import { describe, expect, it } from 'vitest';
import {
  evaluateAchievements,
  rankFor,
  rankProgress,
  unlockedCount,
  type ProfileState,
} from './profile';

const base: ProfileState = {
  badges: 0,
  totalBadges: 18,
  arenaChampion: false,
  bestDepth: 0,
  spireClears: 0,
  ascension: 0,
  tournamentWins: 0,
  tournamentRuns: 0,
  coins: 0,
  balance: 0,
  adventureBadges: 0,
  adventureCaught: 0,
  worldCaught: 0,
  shinyCaught: 0,
  contestRibbons: 0,
  rivalWins: 0,
  rivalLosses: 0,
  pickemHits: 0,
  dailyStreak: 0,
  dailyBest: 0,
  odysseyBestWave: 0,
  odysseyUnlocked: 0,
  fusionsRegistered: 0,
  nuzlockeBadges: 0,
  chimeraWins: 0,
  favorites: 0,
  daybookBest: 0,
  daybookPerfect: 0,
  daybookShortBridges: 0,
  safariBest: 0,
  safariComplete: 0,
  safariCalm: 0,
  pokerFive: false,
  pokerPure: 0,
  pokerBestHand: 0,
  hatcheryChain: 0,
  hatcheryBigClean: 0,
  riftWins: 0,
  riftHeroes: 0,
  riftRisk: 0,
  showdownBest: 0,
  whosThatBest: 0,
  teamSize: 0,
};

describe('profile achievements', () => {
  it('unlocks nothing for a fresh trainer', () => {
    expect(unlockedCount(base)).toBe(0);
  });

  it('reports progress for counter achievements, capped at the target', () => {
    const view = (s: Partial<typeof base>, id: string) =>
      evaluateAchievements({ ...base, ...s }).find((a) => a.achievement.id === id)!;
    expect(view({ worldCaught: 37 }, 'world-50').progress).toEqual({ cur: 37, target: 50 });
    expect(view({ worldCaught: 80 }, 'world-50').progress).toEqual({ cur: 50, target: 50 });
    expect(view({ badges: 4 }, 'all-badges').progress).toEqual({ cur: 4, target: 18 });
    // Yes/no achievements have no counter.
    expect(view({}, 'champion').progress).toBeUndefined();
  });

  it('covers the Pokédex, the Team Builder and the mini-games', () => {
    const ids = (s: Partial<typeof base>) =>
      evaluateAchievements({ ...base, ...s })
        .filter((a) => a.unlocked)
        .map((a) => a.achievement.id);
    expect(ids({ favorites: 25 })).toContain('dex-collector');
    expect(ids({ favorites: 24 })).not.toContain('dex-collector');
    expect(ids({ teamSize: 6 })).toContain('full-squad');
    expect(ids({ showdownBest: 10 })).toContain('showdown-10');
    expect(ids({ whosThatBest: 10 })).toContain('whos-that-10');
    expect(
      evaluateAchievements({ ...base, teamSize: 4 }).find((a) => a.achievement.id === 'full-squad')!
        .progress,
    ).toEqual({ cur: 4, target: 6 });
  });

  it('unlocks the Safari ones at 1000 points, one full area and 10 calm runs', () => {
    const view = (s: Partial<typeof base>, id: string) =>
      evaluateAchievements({ ...base, ...s }).find((a) => a.achievement.id === id)!;
    expect(view({ safariBest: 999 }, 'safari-1000')).toMatchObject({
      unlocked: false,
      progress: { cur: 999, target: 1000 },
    });
    expect(view({ safariBest: 1000 }, 'safari-1000').unlocked).toBe(true);
    expect(view({}, 'safari-area').unlocked).toBe(false);
    expect(view({ safariComplete: 1 }, 'safari-area').unlocked).toBe(true);
    expect(view({ safariCalm: 9 }, 'safari-calm').unlocked).toBe(false);
    expect(view({ safariCalm: 10 }, 'safari-calm').unlocked).toBe(true);
  });

  it('unlocks the Dex Poker ones at five of a color, one pure win and 5000 points', () => {
    const view = (s: Partial<typeof base>, id: string) =>
      evaluateAchievements({ ...base, ...s }).find((a) => a.achievement.id === id)!;
    expect(view({ pokerFive: true }, 'poker-five').unlocked).toBe(true);
    expect(view({}, 'poker-pure').unlocked).toBe(false);
    expect(view({ pokerPure: 1 }, 'poker-pure').unlocked).toBe(true);
    expect(view({ pokerBestHand: 4999 }, 'poker-5000')).toMatchObject({
      unlocked: false,
      progress: { cur: 4999, target: 5000 },
    });
    expect(view({ pokerBestHand: 5000 }, 'poker-5000').unlocked).toBe(true);
  });

  it('unlocks the Hatchery ones at chains of 3 and 4 and one clean big order', () => {
    const view = (s: Partial<typeof base>, id: string) =>
      evaluateAchievements({ ...base, ...s }).find((a) => a.achievement.id === id)!;
    expect(view({ hatcheryChain: 2 }, 'hatchery-chain')).toMatchObject({
      unlocked: false,
      progress: { cur: 2, target: 3 },
    });
    expect(view({ hatcheryChain: 3 }, 'hatchery-chain').unlocked).toBe(true);
    expect(view({ hatcheryChain: 3 }, 'hatchery-chain-4').unlocked).toBe(false);
    expect(view({ hatcheryChain: 4 }, 'hatchery-chain-4').unlocked).toBe(true);
    // The words promise what is counted: a chain can go back to a species, and only one value matters.
    const desc = (id: string) => view({}, id).achievement.desc;
    expect(desc('hatchery-chain')).toContain('a chain of 3');
    expect(desc('hatchery-chain-4')).toContain('a chain of 4');
    expect(desc('hatchery-big')).toContain('31 in the value the client wishes for');
    expect(view({}, 'hatchery-big').unlocked).toBe(false);
    expect(view({ hatcheryBigClean: 1 }, 'hatchery-big').unlocked).toBe(true);
  });

  it('unlocks those of Rift Hunter at the first win, the sixth Pokémon and risk level 3', () => {
    const view = (s: Partial<typeof base>, id: string) =>
      evaluateAchievements({ ...base, ...s }).find((a) => a.achievement.id === id)!;
    expect(view({}, 'rift-win').unlocked).toBe(false);
    expect(view({ riftWins: 1 }, 'rift-win').unlocked).toBe(true);
    expect(view({ riftWins: 9, riftHeroes: 5 }, 'rift-six')).toMatchObject({
      unlocked: false,
      progress: { cur: 5, target: 6 },
    });
    expect(view({ riftHeroes: 6 }, 'rift-six').unlocked).toBe(true);
    expect(view({ riftRisk: 2 }, 'rift-risk').unlocked).toBe(false);
    expect(view({ riftRisk: 3 }, 'rift-risk').unlocked).toBe(true);
    // The words promise what is counted.
    const desc = (id: string) => view({}, id).achievement.desc;
    expect(desc('rift-win')).toContain('or the Daily Run');
    expect(desc('rift-six')).toContain('6 different Pokémon');
    expect(desc('rift-risk')).toContain('risk level 3 or higher');
  });

  it('unlocks odyssey milestones from wave depth and roster size', () => {
    const ids = (s: Partial<typeof base>) =>
      evaluateAchievements({ ...base, ...s })
        .filter((a) => a.unlocked)
        .map((a) => a.achievement.id);
    expect(ids({ odysseyBestWave: 10 })).toContain('odyssey-10');
    expect(ids({ odysseyBestWave: 10 })).not.toContain('odyssey-30');
    expect(ids({ odysseyBestWave: 30 })).toContain('odyssey-30');
    expect(ids({ odysseyUnlocked: 12 })).toContain('odyssey-roster');
  });

  it('unlocks Nuzlocke milestones from the best nuzlocke badge count', () => {
    const ids = (s: Partial<typeof base>) =>
      evaluateAchievements({ ...base, ...s })
        .filter((a) => a.unlocked)
        .map((a) => a.achievement.id);
    expect(ids({ nuzlockeBadges: 1 })).toContain('nuz-survivor');
    expect(ids({ nuzlockeBadges: 1 })).not.toContain('nuz-iron');
    expect(ids({ nuzlockeBadges: 4 })).toContain('nuz-iron');
    expect(ids({})).not.toContain('nuz-survivor');
  });

  it('unlocks chimera milestones from spire chimera wins', () => {
    const ids = (s: Partial<typeof base>) =>
      evaluateAchievements({ ...base, ...s })
        .filter((a) => a.unlocked)
        .map((a) => a.achievement.id);
    expect(ids({})).not.toContain('chimera-slayer');
    expect(ids({ chimeraWins: 1 })).toContain('chimera-slayer');
    expect(ids({ chimeraWins: 1 })).not.toContain('chimera-hunter');
    expect(ids({ chimeraWins: 3 })).toContain('chimera-hunter');
  });

  it('unlocks daily-streak milestones from the best streak', () => {
    const ids = evaluateAchievements({ ...base, dailyBest: 3 })
      .filter((a) => a.unlocked)
      .map((a) => a.achievement.id);
    expect(ids).toContain('daily-3');
    expect(ids).not.toContain('daily-7');
    expect(
      evaluateAchievements({ ...base, dailyBest: 7 }).find((a) => a.achievement.id === 'daily-7')!
        .unlocked,
    ).toBe(true);
  });

  it('unlocks badge milestones progressively', () => {
    expect(
      evaluateAchievements({ ...base, badges: 1 }).find((a) => a.achievement.id === 'first-badge')!
        .unlocked,
    ).toBe(true);
    expect(
      evaluateAchievements({ ...base, badges: 18 }).find((a) => a.achievement.id === 'all-badges')!
        .unlocked,
    ).toBe(true);
    expect(
      evaluateAchievements({ ...base, badges: 9 }).find((a) => a.achievement.id === 'all-badges')!
        .unlocked,
    ).toBe(false);
  });

  it('unlocks spire and champion achievements', () => {
    const s = {
      ...base,
      arenaChampion: true,
      bestDepth: 15,
      spireClears: 1,
      ascension: 3,
      coins: 1200,
    };
    const ids = evaluateAchievements(s)
      .filter((a) => a.unlocked)
      .map((a) => a.achievement.id);
    expect(ids).toContain('champion');
    expect(ids).toContain('spire-clear');
    expect(ids).toContain('ascendant');
    expect(ids).toContain('wealthy');
  });

  it('unlocks adventure, world, contest, rival and oracle achievements', () => {
    const s = {
      ...base,
      adventureBadges: 1,
      adventureCaught: 12,
      worldCaught: 60,
      shinyCaught: 1,
      contestRibbons: 5,
      rivalWins: 4,
      rivalLosses: 1,
      pickemHits: 1,
    };
    const ids = evaluateAchievements(s)
      .filter((a) => a.unlocked)
      .map((a) => a.achievement.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'adv-badge',
        'adv-catcher',
        'world-50',
        'shiny-one',
        'ribbon-one',
        'ribbon-all',
        'rival-lead',
        'oracle',
      ]),
    );
    // A 4–2 record is not yet a 3-win lead.
    const close = evaluateAchievements({ ...base, rivalWins: 4, rivalLosses: 2 });
    expect(close.find((a) => a.achievement.id === 'rival-lead')!.unlocked).toBe(false);
  });
});

describe('rankFor', () => {
  it('escalates with progression', () => {
    expect(rankFor(base)).toBe('Rookie');
    expect(rankFor({ ...base, badges: 4 })).toBe('Adept');
    expect(
      rankFor({ ...base, badges: 18, arenaChampion: true, tournamentWins: 3, spireClears: 2 }),
    ).toBe('Legend');
  });
});

describe('rankProgress', () => {
  it('reports progress toward the next tier', () => {
    const p = rankProgress({ ...base, badges: 5 }); // score 5 → Adept (3..8)
    expect(p.rank).toBe('Adept');
    expect(p.next).toBe('Veteran');
    expect(p.toNext).toBe(3); // 8 - 5
    expect(p.pct).toBe(40); // (5-3)/(8-3)
  });

  it('caps at the top tier', () => {
    const p = rankProgress({
      ...base,
      badges: 18,
      arenaChampion: true,
      tournamentWins: 3,
      spireClears: 2,
    });
    expect(p.rank).toBe('Legend');
    expect(p.next).toBeNull();
    expect(p.toNext).toBe(0);
    expect(p.pct).toBe(100);
  });
});
