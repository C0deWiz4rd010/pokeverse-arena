/* eslint-disable @typescript-eslint/no-misused-promises */
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { Battler } from '../../game/engine';
import { WAVES_PER_BIOME, coinsForWave, type OdysseyReward } from '../../game/odyssey/odyssey';
import { parseOdysseyRun } from '../../game/run/run-snapshot';
import type { MatchOutcome } from '../../game/tournament';
import { OdysseyService } from './odyssey.service';

const mon = (id: number | string, level = 15): Battler => ({
  id: typeof id === 'number' ? id : 0,
  name: `mon-${id}`,
  level,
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

const win: MatchOutcome = { playerWon: true, playerFinalHp: [80] };
const loss: MatchOutcome = { playerWon: false, playerFinalHp: [0] };

const reward = (kind: OdysseyReward['kind'], payload: number | string): OdysseyReward => ({
  kind,
  label: '',
  desc: '',
  payload,
});

/** A promise the test resolves by hand (a download that is still on its way). */
function deferred() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  return { gate, release };
}

describe('Odyssey run integrity', () => {
  let build: ReturnType<typeof vi.fn>;

  const inject = () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: BattlerFactory, useValue: { buildBattler: build } },
        {
          provide: PokeApiClient,
          useValue: { species: () => Promise.reject(new Error('offline')) },
        },
      ],
    });
    return TestBed.inject(OdysseyService);
  };

  async function started(): Promise<OdysseyService> {
    const svc = inject();
    svc.startNewRun(false);
    await svc.pickStarter(25);
    return svc;
  }

  function hold() {
    const d = deferred();
    build.mockImplementation(async (id: number, level: number) => {
      await d.gate;
      return mon(id, level);
    });
    return d;
  }

  beforeEach(() => {
    localStorage.clear();
    build = vi
      .fn()
      .mockImplementation((id: number, level: number) => Promise.resolve(mon(id, level)));
  });

  it('Back while the starter loads starts nothing and keeps the daily unspent', async () => {
    const svc = inject();
    const d = hold();
    svc.startNewRun(true);
    svc.backToHub();
    d.release();
    await new Promise((r) => setTimeout(r));
    expect(svc.phase()).toBe('hub');
    expect(svc.savedRun()).toBeNull();
    expect(svc.dailyAvailable()).toBe(true);
    expect(svc.busy()).toBe(false);
  });

  it('a run abandoned while the wave loads stays abandoned', async () => {
    const svc = await started();
    const d = hold();
    const pending = svc.fight();
    svc.abandon();
    d.release();
    await pending;
    expect(svc.phase()).toBe('lost');
    expect(svc.savedRun()).toBeNull();
    expect(svc.meta().runs).toBe(1);
  });

  it('a run abandoned during a candy rebuild stays abandoned', async () => {
    const svc = await started();
    const d = hold();
    const pending = svc.chooseReward(reward('candy', 2));
    svc.abandon();
    d.release();
    await pending;
    expect(svc.phase()).toBe('lost');
    expect(svc.savedRun()).toBeNull();
    expect(svc.meta().runs).toBe(1);
  });

  it('settle() persists a win at once; a reload resumes the levelling', async () => {
    const svc = await started();
    await svc.fight();
    const pay = coinsForWave(1, svc.spec()!.kind);
    svc.settle(win);
    svc.settle(win);
    expect(svc.phase()).toBe('battle');
    expect(svc.savedRun()?.stage).toBe('levelup');
    expect(svc.coins()).toBe(pay);

    const again = inject();
    again.resumeRun();
    await vi.waitFor(() => expect(again.phase()).toBe('catch'));
    expect(again.coins()).toBe(pay);
    expect(again.partyView()[0]!.mon.level).toBe(16);
    expect(again.partyView()[0]!.hpPct).toBe(80);
  });

  it('a reload while the team levels up after Continue keeps the win', async () => {
    const svc = await started();
    await svc.fight();
    hold();
    svc.onBattleFinished(win);
    const again = inject();
    expect(again.savedRun()?.stage).toBe('levelup');
  });

  it('settle() ends a lost run at once and records it once', async () => {
    const svc = await started();
    await svc.fight();
    svc.settle(loss);
    expect(svc.savedRun()).toBeNull();
    expect(svc.phase()).toBe('battle');
    svc.onBattleFinished(loss);
    expect(svc.phase()).toBe('lost');
    expect(svc.meta().runs).toBe(1);
  });

  it('leaving the victory screen keeps the win', async () => {
    const svc = await started();
    await svc.fight();
    svc.settle(win);
    svc.settleAbandonedFight();
    await vi.waitFor(() => expect(svc.phase()).toBe('catch'));
    expect(svc.savedRun()).not.toBeNull();
  });

  it('thrown balls are not refunded by a reload', async () => {
    const svc = await started();
    await svc.fight();
    svc.onBattleFinished(win);
    await vi.waitFor(() => expect(svc.phase()).toBe('catch'));
    svc.daze.update((d) => ({ ...d!, chance: 0 }));
    svc.throwBall();
    expect(inject().savedRun()?.balls).toBe(4);
  });

  it('a pending item from the trader survives a reload', async () => {
    const svc = await started();
    await svc.chooseReward(reward('item', 'leftovers'));
    svc.coins.set(1000);
    svc.wave.set(WAVES_PER_BIOME - 1);
    svc.spec.update((s) => ({ ...s!, kind: 'boss' }));
    await svc.chooseReward(reward('coins', 0));
    const item = svc.shop().find((e) => e.kind === 'item')!;
    svc.buy(item);
    const coins = svc.coins();

    const again = inject();
    again.resumeRun();
    expect(again.phase()).toBe('shop');
    expect(again.coins()).toBe(coins);
    expect(again.itemChoice()).toMatchObject({ item: item.payload, then: 'stay' });
  });

  it('a pending item from the reward draft survives a reload', async () => {
    const svc = await started();
    await svc.chooseReward(reward('item', 'leftovers'));
    await svc.chooseReward(reward('item', 'life-orb'));
    const again = inject();
    again.resumeRun();
    expect(again.itemChoice()).toMatchObject({ item: 'life-orb', then: 'advance' });
    expect(again.rewards()).toHaveLength(0);
  });

  it('the trader keeps the same stock after buying a relic and reloading', async () => {
    const svc = await started();
    svc.coins.set(1000);
    svc.spec.update((s) => ({ ...s!, kind: 'boss' }));
    await svc.chooseReward(reward('coins', 0));
    svc.buy(svc.shop().find((e) => e.kind === 'relic')!);
    const left = svc.shop().map((e) => e.payload);
    const again = inject();
    again.resumeRun();
    expect(again.shop().map((e) => e.payload)).toEqual(left);
  });

  it('never fields a smaller foe team when a download fails', async () => {
    const svc = await started();
    build.mockImplementationOnce(() => Promise.reject(new Error('x')));
    await svc.fight();
    expect(svc.phase()).toBe('wave');
    expect(svc.setup()).toBeNull();
    expect(svc.error()).toBe('The wave scattered. Try again.');
  });

  it('still reads a snapshot saved by an older version', () => {
    const old = {
      seed: 'ody-1',
      wave: 5,
      balls: 2,
      coins: 12,
      relics: [],
      party: [mon(1)],
      hpFraction: [1],
      stage: 'shop',
      shopStock: [3],
    };
    expect(parseOdysseyRun(old)).toMatchObject({ wave: 5, stage: 'shop', shopStock: [3] });
  });
});
