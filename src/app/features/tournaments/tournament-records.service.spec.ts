import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import type { Battler } from '../../game/engine';
import { TOURNAMENT_MODES, makeTrainer, type Trainer } from '../../game/tournament';
import { TournamentRecords } from './tournament-records.service';
import { flatStats, makeBattler } from '../../../testing/battle';

const mon = (id: number, hp = 100, level = 50): Battler =>
  makeBattler({
    id,
    name: `mon-${id}`,
    level,
    stats: flatStats(hp, 60),
  });

const cpu = (index: number, hp: number): Trainer => makeTrainer(index, false, [mon(index, hp)]);

describe('TournamentRecords', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  const create = () => TestBed.inject(TournamentRecords);

  it('starts with an empty history, no last run and a generated rival', () => {
    const rec = create();
    expect(rec.history()).toEqual([]);
    expect(rec.lastRun()).toBeNull();
    expect(rec.rival().name).toBeTruthy();
  });

  it('logs a won run once with the champion prize and persists it', () => {
    const rec = create();
    const player = makeTrainer(0, true, [mon(1)]);
    const run = {
      placement: 1,
      field: 16,
      champion: player,
      mode: TOURNAMENT_MODES[0]!,
      format: 'single-elim' as const,
      pick: null,
    };
    rec.log(run);
    rec.log(run); // second call is a no-op until resetRun
    expect(rec.history()).toHaveLength(1);
    const last = rec.lastRun()!;
    expect(last.playerWon).toBe(true);
    expect(last.placement).toBe(1);
    expect(last.prize).toBe(360);
    expect(last.pickBonus).toBeUndefined();
    expect(last.modeName).toBe(TOURNAMENT_MODES[0]!.name);

    TestBed.resetTestingModule();
    expect(create().history()).toHaveLength(1);
  });

  it('adds the crystal-ball bonus on a correct call and falls back to mid-table placement', () => {
    const rec = create();
    const winner = cpu(3, 100);
    rec.log({
      placement: 0,
      field: 16,
      champion: winner,
      mode: null,
      format: 'swiss',
      pick: { trainerId: winner.id, payout: 77 },
    });
    const last = rec.lastRun()!;
    expect(last.playerWon).toBe(false);
    expect(last.placement).toBe(9); // ceil(16/2) + 1
    expect(last.pickBonus).toBe(77);
    expect(last.prize).toBe(15 + 77);
    expect(last.modeName).toBe('Tournament');
    expect(last.champion).toBe(winner.name);
  });

  it('allows a new log after resetRun and does not award a bonus for a wrong call', () => {
    const rec = create();
    const champ = cpu(1, 100);
    const base = { field: 8, champion: champ, mode: null, format: 'round-robin' as const };
    rec.log({ ...base, placement: 3, pick: { trainerId: 'someone-else', payout: 50 } });
    expect(rec.lastRun()!.placement).toBe(3);
    expect(rec.lastRun()!.pickBonus).toBeUndefined();

    rec.resetRun();
    expect(rec.lastRun()).toBeNull();
    rec.log({ ...base, placement: 2, champion: null, pick: null });
    expect(rec.history()).toHaveLength(2);
    expect(rec.lastRun()!.champion).toBe('—');
  });

  it('migrates lifetime totals from the existing history once, then never shrinks them', () => {
    const old = Array.from({ length: 30 }, (_, i) => ({
      date: '2026-01-01',
      modeName: 'Classic Cup',
      formatName: 'Single Elimination',
      field: 16,
      placement: i % 3 === 0 ? 1 : 9,
      champion: 'x',
      playerWon: i % 3 === 0,
      prize: 10,
    }));
    appStore.write('tournaments:history', old);
    const rec = create();
    expect(rec.lifetime()).toMatchObject({ runs: 30, titles: 10, prizes: 300, bestPlacement: 1 });

    // A 31st run pushes one old entry out of the capped history — the totals still grow.
    rec.log({
      placement: 9,
      field: 16,
      champion: cpu(1, 100),
      mode: null,
      format: 'single-elim',
      pick: null,
    });
    expect(rec.history()).toHaveLength(30);
    expect(rec.lifetime().runs).toBe(31);
    expect(rec.lifetime().titles).toBe(10);
    expect(rec.lifetime().prizes).toBe(315);

    TestBed.resetTestingModule();
    expect(create().lifetime().runs).toBe(31);
  });

  it('counts match wins in the lifetime totals', () => {
    const rec = create();
    rec.recordMatchWin();
    rec.recordMatchWin();
    expect(rec.lifetime().matchWins).toBe(2);
  });

  it('records rival meetings and persists them', () => {
    const rec = create();
    rec.recordRival(true);
    rec.recordRival(false);
    rec.recordRival(true);
    expect(rec.rival().playerWins).toBe(2);
    expect(rec.rival().rivalWins).toBe(1);
    const name = rec.rival().name;

    TestBed.resetTestingModule();
    const again = create();
    expect(again.rival().name).toBe(name);
    expect(again.rival().playerWins).toBe(2);
  });

  it('injects the rival over the strongest CPU entry and never over the player', () => {
    const rec = create();
    const player = makeTrainer(0, true, [mon(1, 9999)]);
    const weak = cpu(1, 50);
    const strong = cpu(2, 500);
    const out = rec.injectRival([player, weak, strong]);
    expect(out[0]).toBe(player);
    expect(out[1]).toBe(weak);
    expect(out[2]!.id).toBe('rival');
    expect(out[2]!.isRival).toBe(true);
    expect(out[2]!.name).toBe(rec.rival().name);
    expect(out[2]!.team).toHaveLength(1);
  });

  it('gives the rival a level edge that grows with the head-to-head history', () => {
    const rec = create();
    for (let i = 0; i < 6; i++) rec.recordRival(false);
    const strong = cpu(2, 500);
    const out = rec.injectRival([strong]);
    expect(out[0]!.team[0]!.level).toBeGreaterThan(50);
    expect(out[0]!.team[0]!.stats.hp).toBeGreaterThan(500);
  });

  it('leaves the field alone when there is no CPU entry', () => {
    const rec = create();
    const player = makeTrainer(0, true, [mon(1)]);
    const out = rec.injectRival([player]);
    expect(out).toEqual([player]);
  });

  it('adds a rival result on top of what another tab saved', () => {
    const rec = create();
    appStore.write('tournaments:rival', { ...rec.rival(), playerWins: 4 });
    rec.recordRival(true);
    expect(rec.rival().playerWins).toBe(5);
  });

  describe('the best cup of the day', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    });

    afterEach(() => vi.useRealTimers());

    const winner = cpu(3, 100);
    /** Finish a cup of 16: 360 coins for the title, 164 for second place, 15 for place 9. */
    const finish = (
      rec: TournamentRecords,
      placement: number,
      run: { pick?: number; forfeited?: boolean } = {},
    ) => {
      rec.resetRun();
      rec.log({
        placement,
        field: 16,
        champion: placement === 1 ? makeTrainer(0, true, [mon(1)]) : winner,
        mode: null,
        format: 'single-elim',
        pick: run.pick ? { trainerId: winner.id, payout: run.pick } : null,
        forfeited: run.forfeited,
      });
      return rec.lastRun()!;
    };

    it('pays a better cup only the difference and a worse one nothing', () => {
      const rec = create();
      const first = finish(rec, 9);
      expect(first.prize).toBe(15);
      expect(first.fullPrize).toBeUndefined();
      expect(finish(rec, 1)).toMatchObject({ prize: 345, fullPrize: 360 });
      expect(finish(rec, 2)).toMatchObject({ prize: 0, fullPrize: 164 });
      expect(rec.paidToday()).toBe(360);

      // The history can lift the lifetime total, so it has to hold what was really paid.
      TestBed.resetTestingModule();
      const again = create();
      expect(again.lifetime().prizes).toBe(360);
      expect(again.history().map((h) => h.prize)).toEqual([0, 345, 15]);
      expect(finish(again, 1).prize).toBe(0);
    });

    it('pays again on the next day', () => {
      const rec = create();
      finish(rec, 1);
      vi.setSystemTime(new Date('2026-12-24T00:01:00Z'));
      rec.resetRun();
      expect(rec.paidToday()).toBe(0);
      const next = finish(rec, 2);
      expect(next.prize).toBe(164);
      expect(next.fullPrize).toBeUndefined();
      expect(rec.lifetime().prizes).toBe(360 + 164);
    });

    it('still counts a crystal-ball hit in a cup that pays nothing', () => {
      const rec = create();
      finish(rec, 1);
      const hit = finish(rec, 9, { pick: 77 });
      expect(hit).toMatchObject({ prize: 0, fullPrize: 15 + 77, pickBonus: 77 });
      expect(rec.lifetime().pickemHits).toBe(1);
    });

    it('a cup given up pays nothing and does not use up the day', () => {
      const rec = create();
      const quit = finish(rec, 9, { pick: 77, forfeited: true });
      expect(quit.prize).toBe(0);
      expect(quit.fullPrize).toBeUndefined();
      expect(rec.paidToday()).toBe(0);
      expect(finish(rec, 9).prize).toBe(15);
    });

    it('counts a cup that another tab finished', () => {
      const rec = create();
      appStore.write('wallet:day', { day: '2026-12-23', paid: { cup: 164, spire: 900 } });
      expect(finish(rec, 1).prize).toBe(360 - 164);
    });
  });
});
