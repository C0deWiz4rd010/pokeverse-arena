import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ACHIEVEMENTS, DEFAULT_IDENTITY } from '../../core/models/profile';
import { SaveService } from '../../core/storage/save.service';
import { LEADER_LADDER } from '../../game/arena/gym-leaders';
import { dailyKey } from '../../game/daily/daily';
import { ProfileService } from './profile.service';

describe('ProfileService', () => {
  let save: SaveService;

  const create = (): ProfileService => TestBed.inject(ProfileService);

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    save = TestBed.inject(SaveService);
  });

  it('starts from an empty, rookie profile with default identity', () => {
    const svc = create();
    expect(svc.identity()).toEqual(DEFAULT_IDENTITY);
    expect(svc.state()).toMatchObject({
      badges: 0,
      totalBadges: LEADER_LADDER.length,
      arenaChampion: false,
      tournamentRuns: 0,
      worldCaught: 0,
      dailyStreak: 0,
      fusionsRegistered: 0,
      nuzlockeBadges: 0,
    });
    expect(svc.rank()).toBe('Rookie');
    expect(svc.unlocked()).toBe(svc.achievements().filter((a) => a.unlocked).length);
    expect(svc.totalAchievements).toBe(ACHIEVEMENTS.length);
    expect(svc.completion()).toBe(Math.round((svc.unlocked() / svc.totalAchievements) * 100));
    expect(svc.progress().next).toBe('Adept');
  });

  it('aggregates progression from every system on refresh()', () => {
    const svc = create();
    save.write('arena:badges', ['a', 'b', 'c']);
    save.write('arena:champion', true);
    save.write('arena:coins', 120);
    save.write('shop:owned', { 'accent:lagoon': 150 });
    save.write('spire:meta', {
      bestDepth: 9,
      clears: 2,
      bankedCoins: 30,
      ascension: 3,
      chimeraWins: 1,
    });
    save.write('tournaments:history', [
      { playerWon: true, prize: 50, pickBonus: 10 },
      { playerWon: false, prize: 5 },
      { playerWon: true, prize: 25 },
    ]);
    save.write('tournaments:rival', {
      v: 1,
      name: 'Silas',
      title: 'Your Rival',
      seed: 's',
      playerWins: 4,
      rivalWins: 2,
      lastWinner: null,
    });
    save.write('rpg:save', { badges: ['x', 'y'], caught: [1, 2, 3], nuzlocke: { on: true } });
    save.write('rpg:save:2', { badges: ['x', 'y', 'z', 'w'], nuzlocke: {} });
    save.write('rpg:save:3', { badges: ['q'] }); // no nuzlocke: ignored
    save.write('world:caught', [1, 2, 3, 4]);
    save.write('world:shiny', [4]);
    save.write('contest:ribbons', ['cool', 'cute']);
    save.write('fusion:dex', [{}, {}]);
    save.write('odyssey:meta', { bestWave: 25, unlocked: [10, 11, 12] });
    save.write('daily:record', {
      lastKey: dailyKey(),
      lastWonKey: dailyKey(),
      streak: 3,
      best: 6,
      wins: 8,
      plays: 10,
    });

    expect(svc.state().badges).toBe(0); // not refreshed yet
    svc.refresh();
    expect(svc.state()).toMatchObject({
      badges: 3,
      arenaChampion: true,
      bestDepth: 9,
      spireClears: 2,
      ascension: 3,
      chimeraWins: 1,
      tournamentWins: 2,
      tournamentRuns: 3,
      pickemHits: 1,
      coins: 120 + 30 + 80,
      balance: 120 + 30 + 80 - 150,
      rivalWins: 4,
      rivalLosses: 2,
      adventureBadges: 2,
      adventureCaught: 3,
      nuzlockeBadges: 4,
      worldCaught: 4,
      shinyCaught: 1,
      contestRibbons: 2,
      fusionsRegistered: 2,
      dailyStreak: 3,
      dailyBest: 6,
    });
    expect(svc.unlocked()).toBeGreaterThan(2);
    expect(svc.achievements().find((a) => a.achievement.id === 'first-badge')!.unlocked).toBe(true);
    expect(svc.achievements().find((a) => a.achievement.id === 'champion')!.unlocked).toBe(true);
    expect(svc.rank()).not.toBe('Rookie');
    expect(svc.progress().pct).toBeGreaterThanOrEqual(0);
  });

  it('reads favourites, the team roster and the mini-game bests', () => {
    save.write('pokedex:favorites', [1, 4, 7]);
    save.write('team-builder:roster', [{ id: 1 }, { id: 4 }]);
    save.write('showdown-best', 12);
    save.write('whos-that:best', 4);
    const svc = create();
    expect(svc.state()).toMatchObject({
      favorites: 3,
      teamSize: 2,
      showdownBest: 12,
      whosThatBest: 4,
    });
    expect(svc.achievements().find((a) => a.achievement.id === 'showdown-10')!.unlocked).toBe(true);
    expect(svc.achievements().find((a) => a.achievement.id === 'full-squad')!.progress).toEqual({
      cur: 2,
      target: 6,
    });
  });

  it('counts what was played in the Safari before it had achievements', () => {
    // As v3.8.0 wrote it.
    save.write('modes:safari:meta', {
      v: 1,
      settled: 'safari:free:a',
      runs: 14,
      stars: 21,
      best: 1012,
      rank: 3,
      calm: 7,
      book: { 285: [16, 19] },
      complete: [],
    });
    const svc = create();
    const one = (id: string) => svc.achievements().find((a) => a.achievement.id === id)!;
    expect(svc.state()).toMatchObject({ safariBest: 1012, safariComplete: 0, safariCalm: 7 });
    expect(one('safari-1000').unlocked).toBe(true);
    expect(one('safari-area').unlocked).toBe(false);
    expect(one('safari-calm').progress).toEqual({ cur: 7, target: 10 });
  });

  it('counts what was played in Dex Poker before it had achievements', () => {
    // As E3-3 wrote it: no chosen stakes.
    save.write('modes:poker:meta', {
      v: 1,
      settled: 'poker:free:a',
      runs: 9,
      wins: 1,
      rounds: 71,
      bestHand: 5120,
      pure: 0,
      stake: { meadow: 2 },
      book: `5${'0'.repeat(54)}`,
    });
    const svc = create();
    const has = (id: string) => svc.achievements().find((a) => a.achievement.id === id)!.unlocked;
    expect(svc.state()).toMatchObject({ pokerFive: true, pokerPure: 0, pokerBestHand: 5120 });
    expect(['poker-five', 'poker-pure', 'poker-5000'].map(has)).toEqual([true, false, true]);
  });

  it('counts what was hatched before the Hatchery had achievements', () => {
    // As v3.10.0 wrote it.
    save.write('modes:hatchery:meta', {
      v: 1,
      settled: 'hatchery:free:a',
      runs: 5,
      points: 4300,
      best: 1450,
      big: 2,
      bigClean: 1,
      chain: 3,
      heir: null,
      lineage: [],
    });
    const svc = create();
    const has = (id: string) => svc.achievements().find((a) => a.achievement.id === id)!.unlocked;
    expect(svc.state()).toMatchObject({ hatcheryChain: 3, hatcheryBigClean: 1 });
    const ids = ['hatchery-chain', 'hatchery-chain-4', 'hatchery-big'];
    expect(ids.map(has)).toEqual([true, false, true]);
  });

  it('counts what was won before Rift Hunter had achievements', () => {
    // As v3.11.2 wrote it: without a level of risk.
    const old = { v: 1, settled: ['a'], shards: 40, runs: 12, wins: 7, best: 15 };
    save.write('modes:rift:meta', { ...old, won: [25, 1, 4, 7, 94, 35] });
    const svc = create();
    const has = (id: string) => svc.achievements().find((a) => a.achievement.id === id)!.unlocked;
    expect(svc.state()).toMatchObject({ riftWins: 7, riftHeroes: 6, riftRisk: 0 });
    expect(['rift-win', 'rift-six', 'rift-risk'].map(has)).toEqual([true, true, false]);
    // Only a win at level 3 opens level 4.
    save.write('modes:rift:meta', { ...old, risk: 4 });
    svc.refresh();
    expect(has('rift-risk')).toBe(true);
  });

  it('tolerates malformed stored values', () => {
    save.write('modes:rift:meta', { v: 1, wins: 'x', won: 'x', risk: 5 });
    save.write('modes:hatchery:meta', { v: 1, chain: '9', bigClean: -1 });
    save.write('modes:poker:meta', { v: 1, book: '5', pure: 'x', bestHand: -5 });
    save.write('modes:safari:meta', { v: 1, best: 'x', complete: 3 });
    save.write('arena:badges', 'nope');
    save.write('arena:coins', null);
    save.write('tournaments:history', { not: 'a list' });
    const svc = create();
    expect(svc.state().badges).toBe(0);
    expect(svc.state().coins).toBe(0);
    expect(svc.state().tournamentRuns).toBe(0);
    expect(svc.state()).toMatchObject({ safariBest: 0, safariComplete: 0 });
    expect(svc.state()).toMatchObject({ pokerFive: false, pokerPure: 0, pokerBestHand: 0 });
    expect(svc.state()).toMatchObject({ hatcheryChain: 0, hatcheryBigClean: 0 });
    expect(svc.state()).toMatchObject({ riftWins: 0, riftHeroes: 0, riftRisk: 0 });
  });

  it('saves a trimmed identity and falls back to defaults for blanks', () => {
    const svc = create();
    svc.setIdentity('  Ash  ', ' Master of Pallet ');
    expect(svc.identity()).toEqual({ name: 'Ash', title: 'Master of Pallet' });

    svc.setIdentity('   ', '');
    expect(svc.identity()).toEqual(DEFAULT_IDENTITY);

    svc.setIdentity('Misty', 'Gym Leader');
    TestBed.resetTestingModule();
    expect(TestBed.inject(ProfileService).identity()).toEqual({
      name: 'Misty',
      title: 'Gym Leader',
    });
  });
});
