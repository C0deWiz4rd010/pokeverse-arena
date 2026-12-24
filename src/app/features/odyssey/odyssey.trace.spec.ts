import { SeededRng } from '../../core/utils/rng';
import type { Battler, ItemId } from '../../game/engine';
import { ODYSSEY_RELIC_POOL, dailyStarter, type OdysseyReward } from '../../game/odyssey/odyssey';
import { PACTS, type PactId } from '../../game/run/pacts';
import {
  traceMon,
  traceSuite,
  type RunTracer,
  type TraceCase,
  type TraceMode,
} from '../../../testing/run-trace';
import { OdysseyService } from './odyssey.service';
import expected from './run-trace.hashes.json';

/** Recorded marches: what this is for and how to record anew stands in `src/testing/run-trace.ts`. */
const MODE: TraceMode<OdysseyService> = {
  service: OdysseyService,
  signals: {
    phase: true,
    busy: true,
    error: true,
    toast: true,
    toastParams: true,
    newBest: true,
    daily: true,
    dailyAvailable: true,
    itemChoice: true,
    meta: true,
    savedRun: true,
    wave: true,
    balls: true,
    coins: true,
    relics: true,
    isDaily: true,
    phased: true,
    pacts: true,
    spec: true,
    setup: true,
    rewards: true,
    shop: true,
    daze: true,
    runUnlocks: true,
    partyMembers: true,
    partyView: true,
    starters: true,
    relicList: true,
  },
  stored: ['pv:odyssey:', 'pv:world:caught', 'pv:world:shiny', 'pv:pacts:'],
};

type Run = RunTracer<OdysseyService>;

/* ------------------------------------------------------------------- building blocks */

const reward = (kind: OdysseyReward['kind'], payload: string | number): OdysseyReward => ({
  kind,
  label: kind,
  desc: '',
  payload,
});

const ITEMS: readonly ItemId[] = ['leftovers', 'life-orb', 'choice-band', 'lum-berry'];
const party = (size: number, items = 0, level = 24): Battler[] =>
  Array.from({ length: size }, (_, i) =>
    traceMon(i * 6 + 1, level + i, i < items ? { item: ITEMS[i % ITEMS.length] } : {}),
  );

/** A saved march, as this version writes it. */
const save = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  seed: 'ody-77',
  wave: 4,
  balls: 5,
  isDaily: false,
  runUnlocks: [],
  coins: 120,
  relics: ['swift-feather'],
  party: party(3),
  hpFraction: [1, 0.4, 0],
  stage: 'wave',
  ruleset: 1,
  ...over,
});

const resume = (run: Run) => run.act('resume', (svc) => svc.resumeRun());

async function resumeSave(run: Run, over: Record<string, unknown> = {}): Promise<void> {
  await run.loadSave('odyssey:run', save(over));
  await resume(run);
}

const refresh = async (run: Run): Promise<void> => {
  await run.reload();
  await resume(run);
};

async function start(run: Run, starter = 4, pacts?: PactId[]): Promise<void> {
  await run.act('new march', (svc) => svc.startNewRun());
  await run.act(`starter ${starter}`, (svc) => svc.pickStarter(starter, pacts));
}

const startDaily = (run: Run) => run.act('daily march', (svc) => svc.startNewRun(true));
const fight = (run: Run) => run.act('fight', (svc) => svc.fight());

/** Everyone keeps the given part of their HP. */
const outcome = (svc: OdysseyService, won: boolean, hp: (i: number) => number) => ({
  playerWon: won,
  playerFinalHp: (svc.setup()?.playerTeam ?? []).map((m, i) =>
    won ? Math.round(m.stats.hp * hp(i)) : 0,
  ),
});

const settle = (run: Run, won: boolean, hp = (i: number) => 1 - i * 0.3): Promise<void> =>
  run.act(won ? 'win' : 'lose', (svc) => svc.settle(outcome(svc, won, hp)));

const goOn = (run: Run): Promise<void> =>
  run.act('continue', (svc) => svc.onBattleFinished(outcome(svc, true, () => 1)));

async function win(run: Run): Promise<void> {
  await fight(run);
  await settle(run, true);
  await goOn(run);
}

/** Win the wave and go past the catch window to the rewards. */
async function toRewards(run: Run): Promise<void> {
  await win(run);
  await run.act('skip the catch', (svc) => svc.skipCatch());
}

/** Throw a ball whose chance is known. */
const throwBall = (run: Run, chance: 0 | 1): Promise<void> =>
  run.act(chance ? 'catch it' : 'miss it', (svc) => {
    svc.daze.update((d) => d && { ...d, chance });
    svc.throwBall();
  });

const take = (run: Run, option: OdysseyReward): Promise<void> =>
  run.act(`take ${option.kind} ${option.payload}`, (svc) => svc.chooseReward(option));

const abandon = (run: Run) => run.act('give up', (svc) => svc.abandon());
const backToHub = (run: Run) => run.act('back to the hub', (svc) => svc.backToHub());
const holder = (run: Run, i: number) => run.act(`holder ${i}`, (svc) => svc.chooseItemHolder(i));
const sell = (run: Run) => run.act('sell the item', (svc) => svc.sellPendingItem());
const coins = (run: Run, n: number) => run.act(`${n} coins`, (svc) => svc.coins.set(n));
const leaveShop = (run: Run) => run.act('leave the trader', (svc) => svc.leaveShop());
const returnToPage = (run: Run) =>
  run.act('leave the page and return', (svc) => svc.settleAbandonedFight());

/** Buy the first entry of a kind. */
const buy = (run: Run, kind: 'balls' | 'heal' | 'relic' | 'item'): Promise<void> =>
  run.act(`buy ${kind}`, (svc) => {
    const entry = svc.shop().find((e) => e.kind === kind);
    if (entry) svc.buy(entry);
  });

/* ------------------------------------------------------------------ random marches */

/** One march with chance picks: fights, catches, rewards, traders, reloads, a lost connection. */
async function randomMarch(run: Run, seed: number): Promise<void> {
  const pick = new SeededRng(`odyssey script ${seed}`);
  const pacts = [[], ['iron-foes'], ['short-rations', 'no-retreat'], ['unlit-crystal']][seed % 4];
  await run.loadSave('odyssey:meta', {
    bestWave: seed * 2,
    runs: seed,
    unlocked: [16, 19],
    totalCaught: 2,
  });
  if (seed % 6 === 5) await startDaily(run);
  else await start(run, pick.pick(run.svc.starters()), pacts as PactId[]);
  // Some of them start further on, where guardians, traders and full teams are.
  if (seed % 3 === 0) {
    await resumeSave(run, { wave: seed * 9 - 2, party: party(5, 4, 60), hpFraction: [1, 1, 1, 1] });
  }

  for (let n = 0; n < 90 && run.svc.phase() !== 'lost'; n++) {
    if (run.svc.phase() !== 'battle' && pick.chance(0.07)) await refresh(run);
    if (pick.chance(0.04)) await returnToPage(run);
    const step = () => randomStep(run, pick);
    if (pick.chance(0.05)) await run.offline(step);
    else await step();
  }
  await abandon(run);
  await backToHub(run);
  await run.reload();
}

async function randomStep(run: Run, pick: SeededRng): Promise<void> {
  const svc = run.svc;
  if (svc.itemChoice()) {
    if (pick.chance(0.4)) await sell(run);
    else await holder(run, pick.int(0, svc.partyMembers().length - 1));
    return;
  }
  switch (svc.phase()) {
    case 'wave':
      if (pick.chance(0.1))
        await run.act('press twice', (s) => Promise.all([s.fight(), s.fight()]));
      else await fight(run);
      return;
    case 'battle': {
      const left = svc.partyMembers().map(() => (pick.chance(0.15) ? 0 : pick.next()));
      await settle(run, pick.chance(0.97), (i) => left[i] ?? 1);
      if (pick.chance(0.15) && svc.savedRun()) await refresh(run);
      else await goOn(run);
      return;
    }
    case 'catch':
      if (pick.chance(0.8) && svc.balls() > 0) await run.act('throw', (s) => s.throwBall());
      else await run.act('skip the catch', (s) => s.skipCatch());
      return;
    case 'reward':
      await take(run, pick.pick(svc.rewards()));
      return;
    case 'shop': {
      const affordable = svc.shop().filter((e) => e.cost <= svc.coins());
      if (affordable.length && pick.chance(0.75)) {
        const entry = pick.pick(affordable);
        await run.act(`buy ${entry.payload}`, (s) => s.buy(entry));
      } else await leaveShop(run);
      return;
    }
    default:
      return;
  }
}

/* ------------------------------------------------------------------- fixed scripts */

const RANDOM: TraceCase<OdysseyService>[] = Array.from({ length: 20 }, (_, i) => ({
  name: `random march ${i + 1}`,
  play: (run) => randomMarch(run, i + 1),
}));

/** Every pact alone, and more than fit together (the last one is dropped). */
const PACT_SETS: readonly PactId[][] = [
  ...PACTS.map((p) => [p.id]),
  ['iron-foes', 'short-rations', 'no-retreat'],
];

const PACT_CASES: TraceCase<OdysseyService>[] = PACT_SETS.map((pacts) => ({
  name: `pact ${pacts.join(' + ')}`,
  play: async (run) => {
    await start(run, 7, pacts);
    await fight(run);
    await settle(run, true, () => 0.2);
    await goOn(run);
    await run.act('skip the catch', (svc) => svc.skipCatch());
    await take(run, reward('heal', 0.4));
    await refresh(run);
    const stored = run.stored('odyssey:run') as object;
    await run.loadSave('odyssey:run', { ...stored, wave: 10, coins: 500 });
    await resume(run);
    await win(run); // the seal
    await throwBall(run, 1);
    await take(run, reward('coins', 40));
    await buy(run, 'heal');
    await refresh(run);
    await leaveShop(run);
    await abandon(run);
  },
}));

const FIXED: TraceCase<OdysseyService>[] = [
  {
    name: 'daily marches',
    play: async (run) => {
      await run.offline(() => startDaily(run)); // not spent by the failure
      const late = run.downloads.hold();
      await startDaily(run);
      await backToHub(run); // nor by going back
      await run.act('the starter arrives', late);
      await startDaily(run);
      await toRewards(run);
      await refresh(run);
      await take(run, reward('coins', 10));
      await fight(run);
      await settle(run, false);
      await goOn(run);
      await startDaily(run); // refused
      await run.laterBy(1);
      await startDaily(run); // streak 2
      await abandon(run);
      await run.laterBy(3);
      await startDaily(run); // streak 1 again
      await run.reload();
      await run.act('give up the saved march', (svc) => svc.abandonSavedRun());
    },
  },
  {
    name: 'daily march past midnight',
    play: async (run) => {
      const late = run.downloads.hold();
      await startDaily(run);
      await run.laterBy(1);
      await run.act('the starter arrives', late);
      await toRewards(run);
      await refresh(run);
      await abandon(run); // booked on the day it began
      await run.laterBy(1);
      // Two tabs began, the other one was first.
      const second = run.downloads.hold();
      await startDaily(run);
      await run.act('started in between', (svc) =>
        svc.daily.update((d) => ({ ...d, key: '2026-12-25' })),
      );
      await run.act('the starter arrives', second);
      // The starter of the day is picked by the seed alone.
      await start(run, dailyStarter('odyssey-daily-2026-12-25'));
    },
  },
  {
    name: 'daily marches on a page that stays open',
    play: async (run) => {
      await startDaily(run);
      await abandon(run);
      await run.midnightUnnoticed();
      await startDaily(run); // the march of the new day

      // Given up on a later day: booked on the day it began.
      await run.laterBy(1);
      await run.reload();
      await run.act('give up the march of yesterday', (svc) => svc.abandonSavedRun());

      // Saves without their day belong to the day they are touched on.
      await startDaily(run);
      await abandon(run);
      await run.loadSave('odyssey:run', save({ isDaily: true, wave: 9 }));
      await run.midnightUnnoticed();
      await run.act('give up the old daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('odyssey:run', save({ isDaily: true, wave: 9 }));
      await run.midnightUnnoticed();
      await resume(run);
      await fight(run);
      await abandon(run);

      // Begun in two tabs: the other one spent that day, whatever day it is by now.
      const late = run.downloads.hold();
      await startDaily(run);
      await run.act('started in between', (svc) => {
        const key = new Date().toISOString().slice(0, 10);
        svc.daily.update((d) => ({ ...d, key }));
      });
      await run.midnightUnnoticed();
      await run.act('the starter arrives', late);
    },
  },
  {
    name: 'a long march',
    play: async (run) => {
      await start(run, 1);
      while (run.svc.wave() < 11) {
        await win(run);
        if (run.svc.wave() % 3 === 1) await throwBall(run, 1);
        else await run.act('skip the catch', (svc) => svc.skipCatch());
        await take(run, run.svc.rewards()[0]!);
        while (run.svc.itemChoice()) await holder(run, 0);
        if (run.svc.phase() === 'shop') await leaveShop(run);
      }
      await abandon(run); // a new best
      await start(run, 1);
      await abandon(run); // none
      await run.loadSave('odyssey:run', save({ wave: 11 }));
      await resume(run);
      await abandon(run); // a tie is none either
    },
  },
  {
    name: 'catching',
    play: async (run) => {
      await start(run, 25);
      await win(run);
      await throwBall(run, 0);
      await run.reload();
      await resume(run); // the window is gone, the ball too
      await take(run, reward('balls', 2));
      await win(run);
      await throwBall(run, 1); // new, joins
      await take(run, reward('coins', 0));
      await win(run);
      await run.offline(() => throwBall(run, 1)); // only the roster gets it
      await take(run, reward('coins', 0));
      await win(run);
      while (run.svc.phase() === 'catch') await throwBall(run, 0); // out of balls
      await run.act('no more', (svc) => svc.throwBall());
      await resumeSave(run, { party: party(6), hpFraction: [], balls: 3 });
      await win(run);
      await throwBall(run, 1); // full, new
      await take(run, reward('heal', 0.4));
      await run.act('the same wave again', (svc) => svc.wave.set(4));
      await resumeSave(run, { party: party(6), balls: 1 });
      await win(run);
      await throwBall(run, 1); // full, known
      await run.reload();
    },
  },
  {
    name: 'growing and evolving',
    play: async (run) => {
      // Two evolve at once, one cannot be looked up, one is at the cap.
      const team = [
        traceMon(1, 16, { item: 'leftovers' }),
        traceMon(4, 19),
        traceMon(22, 40),
        traceMon(9, 100),
      ];
      await resumeSave(run, { party: team, hpFraction: [0.5, 1, 1, 1] });
      await win(run);
      await throwBall(run, 1);
      await take(run, reward('candy', 2));
      await win(run);
      await run.act('skip the catch', (svc) => svc.skipCatch());
      await take(run, reward('candy', 40)); // evolves the smallest
      await fight(run);
      await settle(run, true);
      await run.offline(() => goOn(run)); // nobody grows
      await run.act('skip the catch', (svc) => svc.skipCatch());
      await run.offline(() => take(run, reward('candy', 2)));
      await refresh(run);
    },
  },
  {
    name: 'items for a full team',
    play: async (run) => {
      await resumeSave(run, { party: party(3, 2) });
      await toRewards(run);
      await take(run, reward('item', 'choice-scarf')); // the last free hand
      await toRewards(run);
      await take(run, reward('item', 'sitrus-berry'));
      await run.act('nothing else goes on meanwhile', (svc) => {
        svc.leaveShop();
        return svc.chooseReward(reward('coins', 500));
      });
      await holder(run, -1);
      await holder(run, 3);
      await holder(run, 1);
      await toRewards(run);
      await take(run, reward('item', 'muscle-band'));
      await refresh(run);
      await sell(run);
      await sell(run); // nothing left to sell
      await holder(run, 0);
      await resumeSave(run, { wave: 10, party: party(2, 2), coins: 900 });
      await toRewards(run);
      await take(run, reward('item', 'lum-berry'));
      await holder(run, 1); // and on to the trader
      await buy(run, 'item');
      await buy(run, 'heal'); // waits
      await leaveShop(run);
      await refresh(run);
      await holder(run, 0);
      await buy(run, 'item');
      await leaveShop(run);
      await resumeSave(run, { wave: 10, party: party(2, 2), coins: 900, stage: 'shop' });
      await buy(run, 'item');
      await sell(run);
      await resumeSave(run, { wave: 10, party: party(2, 2) });
      await toRewards(run);
      await take(run, reward('item', 'lum-berry'));
      await sell(run); // on to the trader as well
      await abandon(run);
    },
  },
  {
    name: 'the trader',
    play: async (run) => {
      await resumeSave(run, { wave: 10, coins: 2000 });
      await toRewards(run);
      await take(run, reward('coins', 100));
      await buy(run, 'balls');
      await buy(run, 'relic');
      await refresh(run); // the same stock is left
      await buy(run, 'relic');
      await buy(run, 'heal');
      await buy(run, 'item');
      await run.act('sold out', (svc) => svc.leaveShop());
      await win(run); // HP of the stronger team and back
      await run.act('skip the catch', (svc) => svc.skipCatch());

      await resumeSave(run, { wave: 20, stage: 'shop', coins: 5, relics: ODYSSEY_RELIC_POOL });
      await buy(run, 'balls'); // too poor
      await coins(run, 900);
      const relic = (id: string) =>
        ({ kind: 'relic', label: '', desc: '', cost: 100, payload: id }) as const;
      await run.act('a relic that is owned already', (svc) => {
        const entry = relic('lucky-coin');
        svc.shop.set([entry]);
        svc.buy(entry);
      });
      await run.act('without the coin', (svc) => {
        svc.relics.set(['focus-charm']);
        const entry = relic('focus-charm');
        svc.shop.set([entry]);
        svc.buy(entry);
      });
      await leaveShop(run);
    },
  },
  {
    name: 'past the level cap',
    play: async (run) => {
      await resumeSave(run, { wave: 84, party: party(6, 6, 97), relics: ['vitamin-boost'] });
      await toRewards(run);
      await take(run, reward('coins', 10));
      await resumeSave(run, { wave: 90, party: party(6, 6, 97) });
      await toRewards(run);
      await abandon(run);
    },
  },
  {
    name: 'failed downloads',
    play: async (run) => {
      await run.act('new march', (svc) => svc.startNewRun());
      await run.offline(() => run.act('starter, offline', (svc) => svc.pickStarter(4)));
      await run.act('starter', (svc) => svc.pickStarter(4));
      await run.offline(() => fight(run));
      await win(run);
      await abandon(run);
    },
  },
  {
    name: 'giving up in every phase',
    play: async (run) => {
      const places: readonly ((run: Run) => Promise<unknown>)[] = [
        () => Promise.resolve(),
        (r) => fight(r),
        async (r) => {
          await fight(r);
          await settle(r, true);
        },
        async (r) => {
          await fight(r);
          await settle(r, false);
        },
        (r) => win(r),
        (r) => toRewards(r),
        async (r) => {
          await resumeSave(r, { party: party(1, 1) });
          await toRewards(r);
          await take(r, reward('item', 'life-orb'));
        },
        (r) => resumeSave(r, { wave: 10, stage: 'shop' }),
      ];
      await run.act('give up at the hub', (svc) => svc.abandon());
      await run.act('new march', (svc) => svc.startNewRun());
      await run.act('give up the starter', (svc) => svc.abandon());
      for (const [i, go] of places.entries()) {
        await start(run, 7);
        await go(run);
        await abandon(run);
        if (i % 2) await abandon(run); // nothing more happens on the summary
        await backToHub(run);
      }
      // A decided fight must not reach into the next run.
      for (const won of [true, false]) {
        await start(run);
        await fight(run);
        await settle(run, won);
        if (won) await abandon(run);
        else await backToHub(run);
        await start(run);
        if (won) await goOn(run); // a second press on the button of the old fight
        await abandon(run);
      }
    },
  },
  {
    name: 'giving up a saved march',
    play: async (run) => {
      await run.act('nothing is saved', (svc) => {
        svc.abandonSavedRun();
        svc.resumeRun();
      });
      for (const [i, stage] of ['wave', 'battle', 'levelup', 'reward', 'shop'].entries()) {
        await run.loadSave('odyssey:run', save({ stage, wave: 9 - i }));
        await run.act(`give up in ${stage}`, (svc) => svc.abandonSavedRun());
      }
      await startDaily(run);
      await run.reload();
      await run.act('give up the daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('odyssey:run', save({ isDaily: true, wave: 9 })); // without its day
      await run.act('give up the old daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('odyssey:run', save());
      const starter = run.downloads.hold();
      await start(run);
      await run.act('give up the saved one meanwhile', (svc) => svc.abandonSavedRun());
      await run.act('the starter arrives', starter);
    },
  },
  {
    name: 'leaving a fight',
    play: async (run) => {
      await start(run);
      await returnToPage(run); // nothing to lose before the fight
      await fight(run);
      await returnToPage(run);
      await start(run);
      await fight(run);
      await settle(run, true);
      await settle(run, false); // decided already
      await returnToPage(run); // keeps the win
      await goOn(run); // a second press must not let the team grow twice
      await run.act('skip the catch', (svc) => svc.skipCatch());
      await take(run, reward('coins', 0));
      await fight(run);
      await settle(run, false);
      await returnToPage(run);
      await returnToPage(run);
      await startDaily(run);
      await fight(run);
      await refresh(run); // a reload in the middle is a loss
      await run.act('continue without a fight', (svc) =>
        svc.onBattleFinished({ playerWon: true, playerFinalHp: [1] }),
      );
    },
  },
  {
    name: 'reload on the victory screen',
    play: async (run) => {
      for (const wave of [4, 5, 10]) {
        await resumeSave(run, { wave });
        await fight(run);
        await settle(run, true, (i) => (i === 1 ? 0 : 0.37));
        await refresh(run); // grows now
        await refresh(run); // the catch window is gone
        await take(run, run.svc.rewards()[0]!);
        await refresh(run);
      }
      if (run.svc.phase() === 'shop') await leaveShop(run);
      await fight(run);
      await settle(run, false);
      await run.reload();
    },
  },
  {
    name: 'late answers',
    play: async (run) => {
      // A starter that arrives after the player went back, while the next one still loads.
      const first = run.downloads.hold();
      await start(run, 1);
      await backToHub(run);
      const second = run.downloads.hold();
      await start(run, 7);
      await run.act('press again', (svc) => svc.pickStarter(4));
      await run.act('the old starter arrives', first);
      await run.act('the new starter arrives', second);
      await abandon(run);
      const daily = run.downloads.hold();
      await startDaily(run);
      await run.act('a free march instead', (svc) => svc.startNewRun());
      await run.act('the daily starter arrives', daily);
      const given = run.downloads.hold();
      await startDaily(run);
      await abandon(run);
      await run.act('the daily starter arrives', given);
      await start(run, 7);

      // Name, number of downloads in a row, the way there, the action.
      const actions: readonly [
        string,
        number,
        (r: Run) => Promise<unknown>,
        (r: Run) => Promise<unknown>,
      ][] = [
        ['a foe', 1, () => Promise.resolve(), fight],
        [
          'the growing team',
          3,
          async (r) => {
            await fight(r);
            await settle(r, true);
          },
          goOn,
        ],
        ['a catch', 1, win, (r) => throwBall(r, 1)],
        ['a candy', 3, toRewards, (r) => take(r, reward('candy', 8))],
      ];
      // Never the same twice in a row: the team of the old march must not pass for the new one.
      const starters = [4, 1, 10, 7];
      let round = 0;
      for (const [name, parts, before, action] of actions) {
        // Given up before each part, and the old rest arrives before and after the new starter.
        for (let arrived = 0; arrived < parts; arrived++) {
          for (const oldFirst of [true, false]) {
            await before(run);
            const slow = run.downloads.hold();
            await action(run);
            await run.act('press on', (svc) => {
              svc.throwBall();
              return Promise.all([svc.fight(), svc.chooseReward(reward('coins', 9))]);
            });
            const late = await run.partsArrive(name, slow, arrived);
            await abandon(run);
            const starter = run.downloads.hold();
            await start(run, starters[round++ % starters.length]);
            const oldArrives = async () => {
              const rest = await run.partsArrive(name, late, parts - arrived);
              await run.act('nothing is left of it', rest);
            };
            if (oldFirst) await oldArrives();
            await run.act('the starter arrives', starter);
            if (!oldFirst) await oldArrives();
          }
        }
      }

      // The save is picked up again while the team still grows: only the new page's turn counts.
      await fight(run);
      await settle(run, true);
      const growing = run.downloads.hold();
      await goOn(run);
      const again = run.downloads.hold();
      await resume(run);
      const rest = await run.partsArrive('the first turn', growing, 3);
      await run.act('nothing is left of it', rest);
      await run.act('the grown team arrives', again);
    },
  },
  {
    name: 'late failures of a march that was given up',
    play: async (run) => {
      const actions: readonly [
        string,
        (r: Run) => Promise<unknown>,
        (r: Run) => Promise<unknown>,
      ][] = [
        [
          'a starter',
          () => run.act('new march', (svc) => svc.startNewRun()),
          (r) => r.act('starter', (svc) => svc.pickStarter(4)),
        ],
        ['a foe', start, fight],
        [
          'a catch',
          async (r) => {
            await start(r);
            await win(r);
          },
          (r) => throwBall(r, 1),
        ],
        [
          'a candy',
          async (r) => {
            await start(r);
            await toRewards(r);
          },
          (r) => take(r, reward('candy', 8)),
        ],
      ];
      for (const [name, before, action] of actions) {
        await before(run);
        const late = run.downloads.hold();
        await run.offline(async () => {
          await action(run);
        });
        await abandon(run);
        await backToHub(run);
        await run.act(`${name} fails`, late);
      }
    },
  },
  {
    name: 'saves of older versions',
    play: async (run) => {
      const old = {
        seed: 'ody-1',
        wave: 10,
        balls: 2,
        coins: 12,
        relics: ['lucky-coin', 'gone-relic'],
        party: party(2, 2),
      };
      const versions: readonly object[] = [
        old, // no stage, no HP
        { ...old, hpFraction: [0.5], stage: 'battle' },
        { ...old, stage: 'battle', pendingItem: { item: 'lum-berry' } },
        { ...old, stage: 'levelup' }, // without the foe
        { ...old, stage: 'reward' },
        { ...old, stage: 'reward', pendingItem: { item: 'lum-berry' } },
        { ...old, stage: 'shop' },
        { ...old, stage: 'shop', shopStock: [3], pendingItem: { item: 'lum-berry', then: 'stay' } },
        { ...old, isDaily: true, pacts: ['iron-foes'] },
      ];
      for (const version of versions) {
        await run.loadSave('odyssey:run', version);
        await resume(run);
        if (run.svc.itemChoice()) await holder(run, 1);
        if (run.svc.phase() === 'wave') await win(run);
        if (run.svc.phase() === 'catch') await throwBall(run, 1);
        if (run.svc.phase() === 'reward') await take(run, reward('heal', 0.4));
        if (run.svc.phase() === 'shop') await leaveShop(run);
        await refresh(run);
      }
      await run.loadSave('odyssey:run', { ...old, party: [] }); // damaged
      await resume(run);
      await run.loadSave('odyssey:meta', { bestWave: 5, runs: 9 });
      await run.loadSave('odyssey:daily', { key: '2026-12-22', best: 7, streak: 4, days: 'x' });
      await startDaily(run);
      await abandon(run);
    },
  },
  {
    name: 'a full storage',
    play: async (run) => {
      await startDaily(run);
      await run.storageFull(async () => {
        await win(run);
        await throwBall(run, 1);
        await take(run, reward('coins', 60));
        await abandon(run);
        await start(run);
        await abandon(run);
      });
      await start(run);
      await abandon(run);
      await run.reload();
    },
  },
];

traceSuite({
  mode: MODE,
  cases: [...RANDOM, ...PACT_CASES, ...FIXED],
  path: 'src/app/features/odyssey/run-trace.hashes.json',
  expected,
  reached: [
    ...['hub', 'starter', 'wave', 'battle', 'catch', 'reward', 'shop', 'lost'],
    'Today’s daily march is done — come back tomorrow.',
    'Your starter overslept. Pick again.',
    'The wave scattered. Try again.',
    'You left the fight — it counts as a loss.',
    'It broke free! Throw again?',
    'It broke free — and that was your last ball.',
    'Caught! The team is full — it joins your starter roster (new!).',
    'Caught! The team is full — it joins your starter roster.',
    'Caught! It joins your starter roster.',
    'Duplicate relic — the trader refunds {0} coins.',
    'Relic gained: {0}',
    'Sold {0} for coins.',
    '{0} swapped {1} for {2}.',
    '{0} now holds {1}.',
    '✨ Evolved: {0}',
  ],
});
