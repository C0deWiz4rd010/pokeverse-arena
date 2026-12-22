/* eslint-disable @typescript-eslint/no-misused-promises */
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { Battler } from '../../game/engine';
import type { RewardOption, SpireNode } from '../../game/spire';
import { parseSpireRun } from '../../game/run/run-snapshot';
import type { MatchOutcome } from '../../game/tournament';
import { SpireService } from './spire.service';

const mon = (id: number, name = `mon-${id}`): Battler => ({
  id,
  name,
  level: 50,
  types: ['normal'],
  stats: {
    hp: 100,
    attack: 60,
    defense: 60,
    'special-attack': 60,
    'special-defense': 60,
    speed: 60,
  },
  moves: [{ name: 'Tackle', type: 'normal', power: 40, accuracy: 100, damageClass: 'physical' }],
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
