/* eslint-disable @typescript-eslint/no-misused-promises */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { Battler } from '../../game/engine';
import type { RewardOption, SpireNode } from '../../game/spire';
import { parseSpireRun } from '../../game/run/run-snapshot';
import type { MatchOutcome } from '../../game/tournament';
import { SpireService } from './spire.service';
import { flatStats, makeBattler } from '../../../testing/battle';

const mon = (id: number, name = `mon-${id}`): Battler =>
  makeBattler({
    id,
    name,
    stats: flatStats(100, 60),
  });

const node = (type: SpireNode['type'], fusion = false): SpireNode => ({
  id: type,
  type,
  label: type,
  icon: 'swords',
  blurb: '',
  ...(type === 'battle' || type === 'boss'
    ? {
        foe: {
          name: 'Rex',
          species: [10, 11],
          level: 40,
          aiTier: 'strong' as const,
          boss: type === 'boss',
          ...(fusion ? { fusion: { head: 6, body: 150 } } : {}),
        },
      }
    : {}),
});

const win: MatchOutcome = { playerWon: true, playerFinalHp: [80, 70] };
const loss: MatchOutcome = { playerWon: false, playerFinalHp: [0, 0] };

const reward = (kind: RewardOption['kind'], payload: string | number): RewardOption => ({
  kind,
  label: kind,
  icon: 'gem',
  blurb: '',
  payload,
});

/** A promise the test resolves by hand (a download that is still on its way). */
function deferred() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
}

describe('Spire run integrity', () => {
  let build: ReturnType<typeof vi.fn>;

  const inject = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [{ provide: BattlerFactory, useValue: { buildBattler: build } }],
    });
    return TestBed.inject(SpireService);
  };

  async function started(party = [mon(1), mon(4)]): Promise<SpireService> {
    const svc = inject();
    await svc.newRun();
    svc.confirmStarters(party);
    return svc;
  }

  /** Hold every following download until released. */
  function hold() {
    const d = deferred();
    build.mockImplementation(async (id: number) => {
      await d.gate;
      return mon(id);
    });
    return d;
  }

  beforeEach(() => {
    localStorage.clear();
    build = vi.fn().mockImplementation((id: number) => Promise.resolve(mon(id)));
  });

  it('a run abandoned while the challenger loads stays abandoned', async () => {
    const svc = await started();
    const d = hold();
    const pending = svc.chooseNode(node('battle'));
    svc.abandon();
    d.release();
    await pending;
    expect(svc.phase()).toBe('lost');
    expect(svc.setup()).toBeNull();
    expect(svc.savedRun()).toBeNull();
    expect(svc.busy()).toBe(false);
  });

  it('a run abandoned while a recruit loads stays abandoned and banks coins once', async () => {
    const svc = await started();
    svc.coins.set(50);
    const d = hold();
    const pending = svc.chooseReward(reward('mon', 20));
    svc.abandon();
    d.release();
    await pending;
    expect(svc.phase()).toBe('lost');
    expect(svc.savedRun()).toBeNull();
    expect(svc.partyView()).toHaveLength(2);
    expect(svc.meta().bankedCoins).toBe(50);
  });

  it('settle() persists a win at once; Continue does not pay twice', async () => {
    const svc = await started();
    await svc.chooseNode(node('battle'));
    svc.settle(win);
    svc.settle(win);
    expect(svc.phase()).toBe('battle');
    expect(svc.setup()).not.toBeNull();
    expect(svc.savedRun()?.stage).toBe('reward');
    expect(svc.coins()).toBe(31);
    svc.onBattleFinished(win);
    expect(svc.phase()).toBe('reward');
    expect(svc.coins()).toBe(31);

    const again = inject();
    again.resumeRun();
    expect(again.phase()).toBe('reward');
    expect(again.coins()).toBe(31);
  });

  it('settle() ends a lost run at once and records it once', async () => {
    const svc = await started();
    await svc.chooseNode(node('battle'));
    svc.coins.set(40);
    svc.settle(loss);
    expect(svc.savedRun()).toBeNull();
    expect(svc.phase()).toBe('battle');
    svc.onBattleFinished(loss);
    expect(svc.phase()).toBe('lost');
    expect(svc.meta().bankedCoins).toBe(40);
  });

  it('leaving the victory screen keeps the win', async () => {
    const svc = await started();
    await svc.chooseNode(node('battle'));
    svc.settle(win);
    svc.settleAbandonedFight();
    expect(svc.phase()).toBe('reward');
    expect(svc.savedRun()?.stage).toBe('reward');
  });

  it('the chimera reward survives a reload', async () => {
    const svc = await started();
    await svc.chooseNode(node('boss', true));
    svc.onBattleFinished(win);
    expect(svc.rewards()[0]!.kind).toBe('chimera');

    const again = inject();
    again.resumeRun();
    expect(again.rewards()[0]!.kind).toBe('chimera');
    await again.chooseReward(again.rewards()[0]!);
    expect(again.partyView()).toHaveLength(3);
  });

  it('shop purchases survive a reload', async () => {
    const svc = await started();
    svc.coins.set(1000);
    await svc.chooseNode(node('shop'));
    const relic = svc.shop().find((e) => e.kind === 'relic')!;
    await svc.buy(relic);
    const coins = svc.coins();
    const left = svc.shop().map((e) => e.payload);

    const again = inject();
    again.resumeRun();
    expect(again.phase()).toBe('shop');
    expect(again.coins()).toBe(coins);
    expect(again.shop().map((e) => e.payload)).toEqual(left);
    expect(again.relicList().map((r) => r!.id)).toEqual([relic.payload]);
  });

  it('a pending held item survives a reload', async () => {
    const svc = await started([
      { ...mon(1), item: 'leftovers' },
      { ...mon(4), item: 'life-orb' },
    ]);
    svc.coins.set(1000);
    await svc.chooseNode(node('shop'));
    const item = svc.shop().find((e) => e.kind === 'item')!;
    await svc.buy(item);
    expect(svc.itemChoice()).not.toBeNull();

    const again = inject();
    again.resumeRun();
    expect(again.itemChoice()).toMatchObject({ item: item.payload, then: 'stay' });
    again.chooseItemHolder(1);
    expect(inject().savedRun()?.party[1]!.item).toBe(item.payload);
  });

  it('never fields a smaller foe team when a download fails', async () => {
    const svc = await started();
    build.mockImplementationOnce(() => Promise.reject(new Error('x')));
    await svc.chooseNode(node('battle'));
    expect(svc.phase()).toBe('map');
    expect(svc.setup()).toBeNull();
    expect(svc.error()).toBe('The challenger never showed. Try the floor again.');
    await svc.chooseNode(node('battle'));
    expect(svc.setup()!.foeTeam).toHaveLength(2);
  });

  describe('coins of the day', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    /** Start a climb and give it up while holding `coins`. */
    async function climb(svc: SpireService, coins: number): Promise<void> {
      await svc.newRun();
      svc.confirmStarters([mon(1)]);
      svc.coins.set(coins);
      svc.abandon();
    }

    it('banks the best climb of a day and says what each one paid', async () => {
      const svc = inject();
      expect(svc.payout()).toBeNull();
      await climb(svc, 145);
      expect(svc.payout()).toEqual({ held: 145, kept: 145, best: 145 });
      await climb(svc, 300);
      expect(svc.payout()).toEqual({ held: 300, kept: 155, best: 300 });
      await climb(svc, 90);
      expect(svc.payout()).toEqual({ held: 90, kept: 0, best: 300 });
      expect(svc.meta()).toMatchObject({ bankedCoins: 300, runs: 3 });
      expect(inject().meta().bankedCoins).toBe(300);
    });

    it('pays a climb on the day it ends', async () => {
      const svc = inject();
      await climb(svc, 100);
      await svc.newRun();
      svc.confirmStarters([mon(1)]);
      svc.coins.set(80);
      vi.setSystemTime(new Date('2026-12-24T00:05:00Z'));
      svc.abandon();
      expect(svc.payout()).toMatchObject({ kept: 80, best: 80 });
      expect(svc.meta().bankedCoins).toBe(180);
    });

    it('a saved climb that is given up shares the best of the day, also a daily one', async () => {
      const svc = inject();
      await climb(svc, 100);
      await svc.newRun(true);
      svc.confirmStarters([mon(1)]);
      await svc.chooseReward(reward('coins', 130));
      const again = inject();
      again.abandonSavedRun();
      expect(again.payout()).toEqual({ held: 130, kept: 30, best: 130 });
      expect(again.meta().bankedCoins).toBe(130);
      expect(again.savedRun()).toBeNull();
      expect(again.daily()).toMatchObject({ key: '2026-12-23', finished: true, result: 2 });
    });

    it('never lowers coins that were banked before the rule', async () => {
      localStorage.setItem(
        'pv:spire:meta',
        JSON.stringify({ v: 1, data: { bestDepth: 5, runs: 9, bankedCoins: 5000 } }),
      );
      const svc = inject();
      await climb(svc, 40);
      await climb(svc, 30);
      expect(svc.meta()).toMatchObject({ bankedCoins: 5040, runs: 11 });
    });

    it('keeps the records another tab wrote meanwhile', async () => {
      const svc = await started();
      const other = { bestDepth: 15, runs: 4, clears: 2, ascension: 2, chimeraWins: 1 };
      const write = (more: object) =>
        localStorage.setItem(
          'pv:spire:meta',
          JSON.stringify({ v: 1, data: { ...other, bankedCoins: 700, ...more } }),
        );
      write({});
      await svc.chooseNode(node('boss', true));
      svc.settle(win);
      expect(svc.meta()).toMatchObject({ clears: 2, chimeraWins: 2, bankedCoins: 700 });
      write({ clears: 3, chimeraWins: 2 });
      svc.coins.set(50);
      svc.abandon();
      expect(svc.meta()).toEqual({
        bestDepth: 15,
        runs: 5,
        clears: 3,
        ascension: 2,
        chimeraWins: 2,
        bankedCoins: 750,
      });
    });

    it('keeps the records of this session while storage is full', async () => {
      const svc = inject();
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('full');
      });
      await climb(svc, 60);
      await climb(svc, 100);
      expect(svc.meta()).toMatchObject({ bankedCoins: 100, runs: 2 });
      vi.restoreAllMocks();
      await climb(svc, 110);
      expect(inject().meta()).toMatchObject({ bankedCoins: 110, runs: 3 });
    });
  });

  it('still reads a snapshot saved by an older version', () => {
    const old = {
      seed: 'spire-1',
      floor: 3,
      coins: 12,
      relics: [],
      party: [mon(1)],
      hpFraction: [0.5],
      choices: [{ id: 'rest-3', type: 'rest' }],
      stage: 'reward',
      rewardFor: 'battle',
    };
    expect(parseSpireRun(old)).toMatchObject({ floor: 3, coins: 12, stage: 'reward' });
  });
});
