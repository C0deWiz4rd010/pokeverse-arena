/** The levels of risk: what each adds, and that level 0 is the game as it always was. */
import { ATTACKERS } from './ai';
import { startFoeArea, WARNING_MIN } from './areas';
import { ELITE } from './codes';
import { BOSSES } from './data/kits';
import { ARCHETYPES, enterFoe, foeHp } from './foes';
import { HELP_STEPS, NO_HELP } from './help';
import { buildMap } from './map';
import { REWARDS } from './rewards';
import {
  RISKS,
  RISK_MOST,
  SHARDS_PLAIN,
  bossesBeginAngry,
  foeHpAt,
  healPctAt,
  moreAttackers,
  openedBy,
  pauseAt,
  shardsMore,
  shardsOf,
  warnPctAt,
} from './risk';
import { roomSpec } from './rooms';
import { newRun, reduceRun, roomOf } from './run';
import type { ArchetypeId, RiskLevel } from './types';
import { KIND, createWorld, type World } from './world';
import { fixtureHero } from '../../../testing/rift-replay';

const pairs = RISKS.slice(1).map((risk) => [(risk - 1) as RiskLevel, risk] as const);

function room(risk: RiskLevel, at = 6, kind: 'fight' | 'boss' = 'fight'): World {
  return createWorld(
    roomSpec({ room: at, kind, risk, warnPct: 100 }, 'risk'),
    fixtureHero(),
    'risk',
  );
}

describe('risk', () => {
  it('adds one thing with each level and keeps those below it', () => {
    const rows = RISKS.map((risk) => [
      foeHpAt(100, risk),
      warnPctAt(100, risk),
      moreAttackers(risk),
      pauseAt(100, risk),
      healPctAt(risk),
      bossesBeginAngry(risk),
    ]);
    expect(rows).toEqual([
      [100, 100, 0, 100, 100, false],
      [115, 100, 0, 100, 100, false],
      [115, 85, 0, 100, 100, false],
      [115, 85, 1, 85, 100, false],
      [115, 85, 1, 85, 50, false],
      [115, 85, 1, 85, 50, true],
    ]);
  });

  it('gives every foe, elite, called one and boss more HP from the first level on', () => {
    for (const kind of Object.keys(ARCHETYPES) as ArchetypeId[]) {
      for (const elite of [0, ELITE.swift, ELITE.shield]) {
        const [usual, more] = ([0, 1] as const).map((risk) => {
          const w = room(risk);
          const i = enterFoe(w, KIND[kind], 41, 5000, 5000, elite, 0);
          return [w.foe.hp[i]!, w.foe.maxHp[i]!, w.foe.shield[i]!];
        });
        const hp = foeHp(kind, 1) * (elite ? 4 : 1);
        expect(usual!.slice(0, 2)).toEqual([hp, hp]);
        expect(more!.slice(0, 2)).toEqual([foeHpAt(hp, 1), foeHpAt(hp, 1)]);
        if (elite === ELITE.shield) expect(more![2]).toBe(Math.floor((foeHpAt(hp, 1) * 30) / 100));
      }
    }
    for (const boss of BOSSES) {
      const w = room(1, boss.zone * 5 + 4, 'boss');
      const i = enterFoe(w, KIND[boss.slug], boss.species, 5000, 5000, 0, 0);
      expect(w.foe.maxHp[i]).toBe(foeHpAt(boss.hp, 1));
    }
  });

  it('shortens the warnings together with the help, but never below the least', () => {
    const start = (assist = NO_HELP, risk: RiskLevel = 2) =>
      newRun({
        species: 25,
        risk,
        assist,
        perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
        daily: false,
      });
    expect(roomOf(start(), 'a').warnPct).toBe(85);
    expect(roomOf(start(NO_HELP, 1), 'a').warnPct).toBe(100);
    const helped = HELP_STEPS.warnPct.map(
      (warnPct) => roomOf(start({ ...NO_HELP, warnPct }), 'a').warnPct,
    );
    expect(helped).toEqual([85, 110, 136]);
    // The help changes in the middle of a run, the level does not.
    const later = reduceRun(start(), { t: 'assist', assist: { ...NO_HELP, warnPct: 160 } }, 'a');
    expect(roomOf(later, 'a').warnPct).toBe(136);

    for (const { warning } of Object.values(ARCHETYPES)) {
      const w = createWorld(
        roomSpec({ room: 0, kind: 'fight', risk: 2, warnPct: 85 }, 'risk'),
        fixtureHero(),
        'risk',
      );
      const i = enterFoe(w, KIND.swarmer, 41, 5000, 5000, 0, 0);
      const at = startFoeArea(w, i, 1, 5000, 5000, 0, 500, 0, warning, 40, 1);
      expect(w.area.windup[at]).toBeGreaterThanOrEqual(WARNING_MIN);
    }
  });

  it('gives a run at a higher level the same map', () => {
    // What changes is how hard it is, never where you are.
    const of = (risk: RiskLevel) => roomSpec({ room: 6, kind: 'fight', risk, warnPct: 100 }, 'map');
    for (const risk of RISKS) expect({ ...of(risk), risk: 0 }).toEqual(of(0));
    expect(buildMap('map').doors).toHaveLength(15);
    expect(ATTACKERS).toEqual([2, 3, 4]);
  });
});

describe('Rift shards at a level of risk', () => {
  it('are 10 % more per level for all that comes after the first zone', () => {
    expect(RISKS.map((risk) => shardsOf({ shards: 65, risk }))).toEqual([65, 70, 75, 80, 85, 90]);
    for (const shards of [0, 2, SHARDS_PLAIN]) {
      expect(RISKS.map((risk) => shardsOf({ shards, risk }))).toEqual(RISKS.map(() => shards));
    }
    // A fight, two harder ones and the first boss.
    const { fight, elite, boss } = REWARDS;
    expect(SHARDS_PLAIN).toBe(fight.shards[0] + 2 * elite.shards[0] + boss.shards[0]);
  });

  it('are never fewer than at the level below, whatever the run has brought', () => {
    for (let shards = 0; shards <= 200; shards++) {
      for (const [below, risk] of pairs) {
        const [less, more] = [below, risk].map((one) => shardsOf({ shards, risk: one }));
        expect(more).toBeGreaterThanOrEqual(less!);
        expect(Number.isInteger(more)).toBe(true);
      }
    }
  });

  it('add up from door to door to what is counted at the end', () => {
    const { fight, elite, boss } = REWARDS;
    for (const risk of RISKS) {
      let [shards, shown] = [0, 0];
      for (let at = 0; at < 15; at++) {
        const more = at % 5 === 4 ? boss.shards[(at - 4) / 5]! : (at % 2 ? elite : fight).shards[0];
        const now = shardsMore({ shards, risk }, more);
        // A door never promises less than it does without risk.
        expect(now).toBeGreaterThanOrEqual(more);
        shown += now;
        shards += more;
      }
      expect(shown).toBe(shardsOf({ shards, risk }));
    }
  });
});

it('a win opens the next level, up to the last one', () => {
  expect(RISKS.map(openedBy)).toEqual([1, 2, 3, 4, 5, 5]);
  expect(RISK_MOST).toBe(5);
});
