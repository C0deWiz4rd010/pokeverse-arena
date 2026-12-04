import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { Battler } from '../../game/engine';
import {
  BASE_STARTERS,
  WAVES_PER_BIOME,
  waveSpec,
  type OdysseyReward,
  type OdysseyShopEntry,
} from '../../game/odyssey/odyssey';
import { OdysseyService } from './odyssey.service';

const mon = (id: number): Battler => ({
  id,
  name: `mon-${id}`,
  level: 5,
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

const reward = (kind: OdysseyReward['kind'], payload: number | string): OdysseyReward => ({
  kind,
  label: '',
  desc: '',
  payload,
});

const shopEntry = (
  kind: OdysseyShopEntry['kind'],
  payload: number | string,
  cost = 10,
): OdysseyShopEntry => ({ kind, label: '', desc: '', cost, payload });

async function startedRun(): Promise<OdysseyService> {
  const svc = TestBed.inject(OdysseyService);
  svc.startNewRun(false);
  await svc.pickStarter(25);
  return svc;
}

describe('OdysseyService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BattlerFactory,
          useValue: { buildBattler: (id: number) => Promise.resolve(mon(id)) },
        },
      ],
    });
  });

  it('starts at the hub, then drafts a starter and enters wave 1', async () => {
    const svc = TestBed.inject(OdysseyService);
    expect(svc.phase()).toBe('hub');
    expect(svc.starters().length).toBeGreaterThan(0);
    svc.startNewRun(false);
    expect(svc.phase()).toBe('starter');
    expect(svc.isDaily()).toBe(false);
    await svc.pickStarter(25);
    expect(svc.phase()).toBe('wave');
    expect(svc.wave()).toBe(1);
    expect(svc.balls()).toBe(5);
    expect(svc.partyView()).toHaveLength(1);
    expect(svc.spec()?.kind).toBe('wild');
  });

  it('a daily march starts with the seeded starter and allows one attempt per day', async () => {
    const svc = TestBed.inject(OdysseyService);
    expect(svc.dailyAvailable()).toBe(true);
    svc.startNewRun(true);
    expect(svc.isDaily()).toBe(true);
    await vi.waitFor(() => expect(svc.phase()).toBe('wave'));
    expect(BASE_STARTERS).toContain(svc.partyView()[0]!.mon.id);
    expect(svc.dailyAvailable()).toBe(false);
    svc.abandon();
    expect(svc.daily()).toMatchObject({ result: 1, finished: true, days: 1 });

    svc.backToHub();
    svc.startNewRun(true); // used up for today
    expect(svc.phase()).toBe('hub');
    expect(svc.error()).toContain('come back tomorrow');
  });

  it('"new personal best" only on a real record, not on a tie', async () => {
    const svc = await startedRun();
    svc.wave.set(4);
    svc.abandon();
    expect(svc.newBest()).toBe(true);
    svc.backToHub();
    svc.startNewRun(false);
    await svc.pickStarter(25);
    svc.wave.set(4);
    svc.abandon();
    expect(svc.newBest()).toBe(false);
  });

  it('a new run records the saved one first', async () => {
    const svc = await startedRun();
    svc.wave.set(3);
    svc.abandon();
    const runs = svc.meta().runs;
    svc.backToHub();
    svc.startNewRun(false);
    await svc.pickStarter(25);
    svc.abandonSavedRun();
    expect(svc.meta().runs).toBe(runs + 1);
    expect(svc.savedRun()).toBeNull();
  });

  it('a reload mid-fight counts the fight as lost', async () => {
    const svc = await startedRun();
    await svc.fight();
    expect(svc.savedRun()!.stage).toBe('battle');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BattlerFactory,
          useValue: { buildBattler: (id: number) => Promise.resolve(mon(id)) },
        },
      ],
    });
    const again = TestBed.inject(OdysseyService);
    again.resumeRun();
    expect(again.phase()).toBe('lost');
    expect(again.savedRun()).toBeNull();
  });

  it('a full team picks the holder of a new item instead of losing one silently', async () => {
    const svc = await startedRun();
    await svc.chooseReward(reward('item', 'leftovers'));
    await svc.chooseReward(reward('item', 'life-orb'));
    expect(svc.itemChoice()?.item).toBe('life-orb');
    svc.chooseItemHolder(0);
    expect(svc.partyView()[0]!.mon.item).toBe('life-orb');
    expect(svc.toast()).toContain('swapped');
  });

  it('goes back to the starter screen when the starter cannot be built', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: BattlerFactory,
          useValue: { buildBattler: () => Promise.reject(new Error('offline')) },
        },
      ],
    });
    const svc = TestBed.inject(OdysseyService);
    svc.startNewRun(false);
    await svc.pickStarter(25);
    expect(svc.phase()).toBe('starter');
    expect(svc.error()).toBeTruthy();
    expect(svc.busy()).toBe(false);
  });

  it('applies balls, coins, heal and item rewards then moves to the next wave', async () => {
    const svc = await startedRun();
    await svc.chooseReward(reward('balls', 3));
    expect(svc.balls()).toBe(8);
    expect(svc.wave()).toBe(2);
    await svc.chooseReward(reward('coins', 40));
    expect(svc.coins()).toBe(40);
    await svc.chooseReward(reward('heal', 0.5));
    await svc.chooseReward(reward('item', 'leftovers'));
    expect(svc.partyView()[0]!.mon.item).toBe('leftovers');
    expect(svc.wave()).toBe(5);
  });

  it('a boss wave leads to the trader, who sells and refuses like the Spire shop', async () => {
    const svc = await startedRun();
    svc.wave.set(WAVES_PER_BIOME);
    svc.spec.set(waveSpec(WAVES_PER_BIOME, 'x'));
    await svc.chooseReward(reward('coins', 0));
    expect(svc.phase()).toBe('shop');
    expect(svc.shop().length).toBeGreaterThan(0);

    const ballsBefore = svc.balls();
    svc.buy(shopEntry('balls', 2)); // too poor
    expect(svc.balls()).toBe(ballsBefore);

    svc.coins.set(500);
    svc.buy(shopEntry('balls', 2));
    svc.buy(shopEntry('heal', 0.3));
    svc.buy(shopEntry('relic', 'lucky-coin'));
    svc.buy(shopEntry('relic', 'lucky-coin')); // duplicate refunds
    svc.buy(shopEntry('item', 'life-orb'));
    expect(svc.balls()).toBe(ballsBefore + 2);
    expect(svc.relics()).toEqual(['lucky-coin']);

    svc.leaveShop();
    expect(svc.phase()).toBe('wave');
    expect(svc.wave()).toBe(WAVES_PER_BIOME + 1);
  });

  it('abandoning ends the run, records it and clears the save; backToHub resets', async () => {
    const svc = await startedRun();
    expect(svc.savedRun()).not.toBeNull();
    svc.abandon();
    expect(svc.phase()).toBe('lost');
    expect(svc.savedRun()).toBeNull();
    expect(svc.meta().runs).toBe(1);
    svc.backToHub();
    expect(svc.phase()).toBe('hub');
    expect(svc.spec()).toBeNull();

    svc.abandon(); // from the hub: stays put
    expect(svc.phase()).toBe('hub');
  });
});
