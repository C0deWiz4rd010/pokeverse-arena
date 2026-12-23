import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { Battler } from '../../game/engine';
import type { FoeSpec, RewardOption, SpireNode } from '../../game/spire';
import { SpireService } from './spire.service';
import { flatStats, makeBattler } from '../../../testing/battle';

const mon = (id: number, name = `mon-${id}`, level = 50): Battler =>
  makeBattler({
    id,
    name,
    level,
    stats: flatStats(100, 60),
  });

const foe = (over: Partial<FoeSpec> = {}): FoeSpec => ({
  name: 'Rival Rex',
  species: [10, 11],
  level: 40,
  aiTier: 'strong',
  boss: false,
  ...over,
});

const battleNode = (type: 'battle' | 'elite' | 'boss', over: Partial<FoeSpec> = {}): SpireNode => ({
  id: `n-${type}`,
  type,
  label: type,
  icon: 'swords',
  blurb: '',
  foe: foe({ boss: type === 'boss', ...over }),
});

const reward = (kind: RewardOption['kind'], payload: string | number): RewardOption => ({
  kind,
  label: kind,
  icon: 'gem',
  blurb: '',
  payload,
});

describe('SpireService battle flow', () => {
  let buildBattler: ReturnType<typeof vi.fn>;

  async function started(party = [mon(1), mon(4)]): Promise<SpireService> {
    TestBed.configureTestingModule({
      providers: [{ provide: BattlerFactory, useValue: { buildBattler } }],
    });
    const svc = TestBed.inject(SpireService);
    await svc.newRun();
    svc.confirmStarters(party);
    return svc;
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    buildBattler = vi
      .fn()
      .mockImplementation((id: number, level = 50) => Promise.resolve(mon(id, `mon-${id}`, level)));
  });

  describe('starting a battle', () => {
    it('builds the foe team and the match setup for a trainer battle', async () => {
      const svc = await started();
      buildBattler.mockClear();
      await svc.chooseNode(battleNode('battle'));

      expect(svc.phase()).toBe('battle');
      expect(svc.busy()).toBe(false);
      expect(buildBattler).toHaveBeenCalledWith(10, 40);
      expect(buildBattler).toHaveBeenCalledWith(11, 40);
      const setup = svc.setup()!;
      expect(setup.foe.name).toBe('Rival Rex');
      expect(setup.foe.title).toBe('Challenger');
      expect(setup.aiTier).toBe('strong');
      expect(setup.playerStartHp).toEqual([100, 100]);
      expect(setup.player.isPlayer).toBe(true);
      expect(setup.foeTeam).toHaveLength(2);
      expect(setup.foeAce).toBeUndefined();
      expect(setup.match.id).toBe('spire-1');
    });

    it('titles guardians and chimera keepers and announces the chimera ace', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('boss'));
      expect(svc.setup()!.foe.title).toBe('Floor Guardian');

      await svc.chooseNode(battleNode('boss', { fusion: { head: 6, body: 150 } }));
      const setup = svc.setup()!;
      expect(setup.foe.title).toBe('Chimera Keeper');
      expect(setup.foeTeam).toHaveLength(3); // two species + the fused ace
      expect(setup.foeAce).toContain('forbidden splice');
    });

    it('aborts back to the map when a foe fails to load', async () => {
      const svc = await started();
      buildBattler.mockRejectedValue(new Error('offline'));
      await svc.chooseNode(battleNode('battle'));
      expect(svc.phase()).toBe('map');
      expect(svc.error()).toBe('The challenger never showed. Try the floor again.');
      expect(svc.busy()).toBe(false);
    });

    it('carries remaining HP into the next fight', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [30, 60] });
      expect(svc.partyView().map((p) => p.hpPct)).toEqual([30, 60]);
      svc.skipReward();
      await svc.chooseNode(battleNode('battle'));
      expect(svc.setup()!.playerStartHp).toEqual([30, 60]);
    });
  });

  describe('after a battle', () => {
    it('a defeat ends the run and records the meta', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: false, playerFinalHp: [0, 0] });
      expect(svc.phase()).toBe('lost');
      expect(svc.setup()).toBeNull();
      expect(svc.savedRun()).toBeNull();
      expect(svc.meta().bestDepth).toBe(1);
    });

    it('victories pay more for elites and bosses and offer a reward draft', async () => {
      const normal = await started();
      await normal.chooseNode(battleNode('battle'));
      normal.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      expect(normal.phase()).toBe('reward');
      expect(normal.coins()).toBe(25 + 6);
      expect(normal.rewards().length).toBeGreaterThan(0);

      TestBed.resetTestingModule();
      localStorage.clear();
      const elite = await started();
      await elite.chooseNode(battleNode('elite'));
      elite.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      expect(elite.coins()).toBe(25 + 6 + 30);

      TestBed.resetTestingModule();
      localStorage.clear();
      const boss = await started();
      await boss.chooseNode(battleNode('boss'));
      boss.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      expect(boss.coins()).toBe(25 + 6 + 80);
    });

    it('beating a chimera adds a chimera reward that can be tamed', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('boss', { fusion: { head: 6, body: 150 } }));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      expect(svc.meta().chimeraWins).toBe(1);
      expect(svc.rewards()[0]!.kind).toBe('chimera');
      expect(svc.coins()).toBeGreaterThan(25 + 6 + 80); // bonus 60 included

      await svc.chooseReward(svc.rewards()[0]!);
      expect(svc.partyView()).toHaveLength(3);
      expect(svc.partyView()[2]!.hpPct).toBe(100);
      expect(svc.toast()).toContain('was tamed');
    });

    it('a pact raises the chimera in the fight, not the one that is tamed', async () => {
      const svc = await started();
      await svc.chooseNode(
        battleNode('boss', { fusion: { head: 6, body: 150 }, level: 43, baseLevel: 40 }),
      );
      expect(svc.setup()!.foeTeam.at(-1)!.level).toBe(45);
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      await svc.chooseReward(svc.rewards()[0]!);
      expect(svc.partyView()[2]!.mon.level).toBe(42);
    });

    it('a full party turns the chimera into coins', async () => {
      const svc = await started([mon(1), mon(2), mon(3)]);
      for (const id of [20, 21, 22]) {
        await svc.chooseReward(reward('mon', id));
        await vi.waitFor(() => expect(svc.partyView().length).toBe(3 + (id - 19)));
      }
      expect(svc.partyView()).toHaveLength(6);

      await svc.chooseNode(battleNode('boss', { fusion: { head: 6, body: 150 } }));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100, 100, 100, 100, 100] });
      const coins = svc.coins();
      await svc.chooseReward(svc.rewards()[0]!);
      expect(svc.partyView()).toHaveLength(6);
      expect(svc.coins()).toBe(coins + 90);
      expect(svc.toast()).toContain('dissolves into coins');
    });
  });

  describe('recruiting', () => {
    it('a recruit at a full party becomes coins', async () => {
      const svc = await started([mon(1), mon(2), mon(3)]);
      for (const id of [20, 21, 22]) {
        await svc.chooseReward(reward('mon', id));
        await vi.waitFor(() => expect(svc.partyView().length).toBe(3 + (id - 19)));
      }
      const coins = svc.coins();
      await svc.chooseReward(reward('mon', 30));
      expect(svc.partyView()).toHaveLength(6);
      expect(svc.coins()).toBe(coins + 60);
      expect(svc.toast()).toContain('converted to coins');
    });

    it('a recruit that cannot be built turns into coins with a message', async () => {
      const svc = await started();
      buildBattler.mockRejectedValue(new Error('offline'));
      const coins = svc.coins();
      await svc.chooseReward(reward('mon', 30));
      expect(svc.partyView()).toHaveLength(2);
      expect(svc.coins()).toBe(coins + 60);
      expect(svc.toast()).toContain('lost on the way');
      expect(svc.busy()).toBe(false);
    });

    it('a recruit is in the party (and the save) before the next floor starts', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [50, 50] });
      await svc.chooseReward(reward('mon', 25));
      expect(svc.floor()).toBe(2);
      expect(svc.savedRun()!.party.map((m) => m.id)).toContain(25);
      expect(svc.savedRun()!.hpFraction).toEqual([0.5, 0.5, 1]);
    });

    it('a failed shop recruit refunds its price', async () => {
      const svc = await started();
      await svc.chooseNode({ id: 's', type: 'shop', label: '', icon: 'gem', blurb: '' });
      svc.coins.set(500);
      buildBattler.mockRejectedValue(new Error('offline'));
      const entry = { kind: 'mon', label: '', icon: 'gem', cost: 50, payload: 25 } as const;
      svc.shop.set([entry]);
      await svc.buy(entry);
      expect(svc.coins()).toBe(500);
      expect(svc.toast()).toContain('refunded');
    });

    it('a shop recruit joins the party and is removed from stock', async () => {
      const svc = await started();
      await svc.chooseNode({ id: 's', type: 'shop', label: '', icon: 'gem', blurb: '' });
      svc.coins.set(10_000);
      const entry = { kind: 'mon', label: '', icon: 'gem', cost: 50, payload: 25 } as const;
      svc.shop.set([entry]);
      await svc.buy(entry);
      await vi.waitFor(() => expect(svc.partyView()).toHaveLength(3));
      expect(svc.coins()).toBe(10_000 - 50);
      expect(svc.shop()).toEqual([]);
    });
  });

  describe('non-battle nodes', () => {
    it('a rest heals half the party HP', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [10, 20] });
      svc.skipReward();
      await svc.chooseNode({ id: 'r', type: 'rest', label: '', icon: 'heart', blurb: '' });
      expect(svc.partyView().map((p) => p.hpPct)).toEqual([60, 70]);
    });

    it('events resolve to a heal, coins or an item across floors', async () => {
      const toasts = new Set<string>();
      for (let i = 0; i < 12 && toasts.size < 3; i++) {
        TestBed.resetTestingModule();
        localStorage.clear();
        const svc = await started();
        for (let f = 0; f < i; f++) svc.skipReward();
        await svc.chooseNode({ id: 'e', type: 'event', label: '', icon: 'gem', blurb: '' });
        toasts.add(svc.toast()!);
      }
      expect(toasts.size).toBeGreaterThanOrEqual(1);
      for (const t of toasts) {
        expect(t.includes('spring') || t.includes('cache of coins') || t.includes('merchant')).toBe(
          true,
        );
      }
    });

    it('treasure grants coins and a relic', async () => {
      const svc = await started();
      await svc.chooseNode({ id: 't', type: 'treasure', label: '', icon: 'gem', blurb: '' });
      expect(svc.coins()).toBeGreaterThanOrEqual(40);
      expect(svc.relics()).toHaveLength(1);
      expect(svc.toast()).toContain('Relic gained');
      expect(svc.relicList()).toHaveLength(1);
    });
  });

  describe('carried damage, items and resume', () => {
    it('a fainted member stays fainted until healed', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [0, 40] });
      svc.skipReward();
      await svc.chooseNode(battleNode('battle'));
      expect(svc.setup()!.playerStartHp).toEqual([0, 40]);
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [0, 40] });
      svc.skipReward();
      await svc.chooseNode({ id: 'r', type: 'rest', label: '', icon: 'heart', blurb: '' });
      expect(svc.partyView().map((p) => p.hpPct)).toEqual([50, 90]); // the rest revives
    });

    it('elite foes carry their held items', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('elite', { items: ['life-orb', 'leftovers'], elite: true }));
      const team = svc.setup()!.foeTeam;
      expect(team[0]!.item).toBe('life-orb');
      expect(team[1]!.item).toBe('leftovers');
      expect(svc.setup()!.foe.title).toBe('Elite Climber');
    });

    it('an elite win always offers a relic', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('elite', { elite: true }));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      expect(svc.rewards().some((r) => r.kind === 'relic')).toBe(true);
    });

    it('a full party picks who holds a new item (swap, not overwrite) or sells it', async () => {
      const svc = await started([
        { ...mon(1), item: 'leftovers' },
        { ...mon(4), item: 'life-orb' },
      ]);
      await svc.chooseReward(reward('item', 'choice-scarf'));
      expect(svc.itemChoice()?.item).toBe('choice-scarf');
      expect(svc.floor()).toBe(1); // waits for the choice
      svc.chooseItemHolder(1);
      expect(svc.partyMembers()[1]!.item).toBe('choice-scarf');
      expect(svc.partyMembers()[0]!.item).toBe('leftovers');
      expect(svc.toast()).toContain('swapped');
      expect(svc.floor()).toBe(2);

      const coins = svc.coins();
      await svc.chooseReward(reward('item', 'sitrus-berry'));
      svc.sellPendingItem();
      expect(svc.coins()).toBeGreaterThan(coins);
      expect(svc.floor()).toBe(3);
    });

    it('a reload mid-fight counts the fight as lost — no free retry', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      expect(svc.savedRun()!.stage).toBe('battle');

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: BattlerFactory, useValue: { buildBattler } }],
      });
      const again = TestBed.inject(SpireService);
      again.resumeRun();
      expect(again.phase()).toBe('lost');
      expect(again.savedRun()).toBeNull();
      expect(again.meta().runs).toBe(1);
    });

    it('leaving the screen mid-fight in the same session is a loss too', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.settleAbandonedFight();
      expect(svc.phase()).toBe('lost');
    });

    it('a reload on the reward screen resumes the same reward draft', async () => {
      const svc = await started();
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: true, playerFinalHp: [100, 100] });
      const kinds = svc.rewards().map((r) => r.kind);

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [{ provide: BattlerFactory, useValue: { buildBattler } }],
      });
      const again = TestBed.inject(SpireService);
      again.resumeRun();
      expect(again.phase()).toBe('reward');
      expect(again.rewards().map((r) => r.kind)).toEqual(kinds);
      expect(again.coins()).toBe(svc.coins());
    });

    it('a new run records the saved one as a loss', async () => {
      const svc = await started();
      expect(svc.savedRun()).not.toBeNull();
      svc.abandonSavedRun();
      expect(svc.savedRun()).toBeNull();
      expect(svc.meta().runs).toBe(1);
    });
  });

  describe('daily climb', () => {
    it('allows one counted attempt per day with its own record', async () => {
      TestBed.configureTestingModule({
        providers: [{ provide: BattlerFactory, useValue: { buildBattler } }],
      });
      const svc = TestBed.inject(SpireService);
      expect(svc.dailyAvailable()).toBe(true);
      await svc.newRun(true);
      expect(svc.isDaily()).toBe(true);
      expect(svc.ascension()).toBe(0);
      // Drafting alone does not spend the day's attempt — starting the climb does.
      expect(svc.dailyAvailable()).toBe(true);
      svc.confirmStarters([mon(1), mon(4)]);
      expect(svc.dailyAvailable()).toBe(false);
      await svc.chooseNode(battleNode('battle'));
      svc.onBattleFinished({ playerWon: false, playerFinalHp: [0, 0] });
      expect(svc.daily()).toMatchObject({ result: 1, finished: true, best: 1, days: 1 });

      await svc.newRun(true); // a second daily the same day is refused
      expect(svc.error()).toContain('come back tomorrow');
    });
  });

  describe('abandoning and ending', () => {
    it('abandoning from the shop or reward screen ends the run', async () => {
      const svc = await started();
      await svc.chooseNode({ id: 's', type: 'shop', label: '', icon: 'gem', blurb: '' });
      svc.abandon();
      expect(svc.phase()).toBe('lost');
      expect(svc.savedRun()).toBeNull();
    });

    it('a duplicate relic reward refunds coins', async () => {
      const svc = await started();
      await svc.chooseReward(reward('relic', 'lucky-coin'));
      const coins = svc.coins();
      await svc.chooseReward(reward('relic', 'lucky-coin'));
      expect(svc.relics()).toEqual(['lucky-coin']);
      expect(svc.coins()).toBeGreaterThan(coins);
    });
  });
});
