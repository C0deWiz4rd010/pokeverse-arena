import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { SpireNode } from '../../game/spire';
import { flatStats, makeBattler } from '../../../testing/battle';
import { OdysseyService } from '../odyssey/odyssey.service';
import { SpireService } from '../spire/spire.service';
import { PactPickerComponent } from './pact-picker';
import { SealStore } from './seal.store';

const mon = (id: number, level = 50) =>
  makeBattler({ id, name: `mon-${id}`, level, stats: flatStats(100, 60) });

const boss: SpireNode = {
  id: 'n-boss',
  type: 'boss',
  label: 'Boss',
  icon: 'crown',
  blurb: '',
  foe: { name: 'Warden', species: [10, 11], level: 40, aiTier: 'elite', boss: true },
};
const rest: SpireNode = { id: 'n-rest', type: 'rest', label: 'Rest', icon: 'heart', blurb: '' };

function configure(): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: BattlerFactory,
        useValue: { buildBattler: (id: number, level?: number) => Promise.resolve(mon(id, level)) },
      },
    ],
  });
}

async function climb(pacts: Parameters<SpireService['confirmStarters']>[1] = []) {
  const svc = TestBed.inject(SpireService);
  await svc.newRun();
  svc.confirmStarters([mon(1), mon(4)], pacts);
  return svc;
}

describe('pacts in a run', () => {
  beforeEach(() => {
    localStorage.clear();
    configure();
  });

  it('locks Tera and switching and gives the guardian a phase', async () => {
    const svc = await climb(['unlit-crystal', 'no-retreat']);
    await svc.chooseNode(boss);
    const setup = svc.setup()!;
    expect(setup.teraLocked).toBe(true);
    expect(setup.noSwitch).toBe(true);
    expect(setup.boss).toBeDefined();
  });

  it('halves healing and keeps the pacts across a reload', async () => {
    const svc = await climb(['short-rations']);
    await svc.chooseNode(boss);
    svc.onBattleFinished({ playerWon: true, playerFinalHp: [20, 20] });
    svc.skipReward();
    await svc.chooseNode(rest);
    expect(svc.partyView()[0]!.hpPct).toBe(45);

    configure();
    const again = TestBed.inject(SpireService);
    again.resumeRun();
    expect(again.pacts()).toEqual(['short-rations']);
    expect(again.phased()).toBe(true);
  });

  it('earns the seal of a guardian floor once', async () => {
    const svc = await climb(['iron-foes']);
    svc.floor.set(5);
    await svc.chooseNode(boss);
    svc.settle({ playerWon: true, playerFinalHp: [20, 20] });
    expect(TestBed.inject(SealStore).earned()).toEqual(['spire:iron-foes:5']);
  });

  it('a save from before the ruleset resumes without phases or pacts', async () => {
    await climb(['no-retreat']);
    const key = Object.keys(localStorage).find((k) => k.endsWith('spire:run'))!;
    const stored = JSON.parse(localStorage.getItem(key)!) as { data: Record<string, unknown> };
    delete stored.data['ruleset'];
    localStorage.setItem(key, JSON.stringify(stored));
    configure();
    const svc = TestBed.inject(SpireService);
    svc.resumeRun();
    expect(svc.phased()).toBe(false);
    expect(svc.pacts()).toEqual([]);
    await svc.chooseNode(boss);
    expect(svc.setup()!.boss).toBeUndefined();
    expect(svc.setup()!.noSwitch).toBeUndefined();
  });

  it('an Odyssey march carries its pacts into the waves', async () => {
    const svc = TestBed.inject(OdysseyService);
    svc.startNewRun(false);
    await svc.pickStarter(25, ['unlit-crystal']);
    await svc.fight();
    expect(svc.setup()!.teraLocked).toBe(true);
    expect(svc.savedRun()!.pacts).toEqual(['unlit-crystal']);
  });

  it('the picker locks what would be too heavy', async () => {
    const fixture = TestBed.createComponent(PactPickerComponent);
    fixture.componentRef.setInput('mode', 'spire');
    fixture.componentRef.setInput('chosen', ['iron-foes', 'short-rations']);
    await fixture.whenStable();
    const boxes = [...(fixture.nativeElement as HTMLElement).querySelectorAll('input')];
    expect(boxes.map((b) => b.disabled)).toEqual([true, true, false, false]);
  });
});
