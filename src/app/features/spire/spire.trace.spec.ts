import { SeededRng } from '../../core/utils/rng';
import type { Battler, ItemId } from '../../game/engine';
import { PACTS, type PactId } from '../../game/run/pacts';
import { RELICS, generateFloorChoices } from '../../game/spire';
import type { FoeSpec, RewardOption, SpireNode, SpireNodeType } from '../../game/spire';
import {
  traceMon,
  traceSuite,
  type RunTracer,
  type TraceCase,
  type TraceMode,
} from '../../../testing/run-trace';
import expected from './run-trace.hashes.json';
import { SpireService } from './spire.service';

/** Recorded climbs: what this is for and how to record anew stands in `src/testing/run-trace.ts`. */
const MODE: TraceMode<SpireService> = {
  service: SpireService,
  signals: {
    phase: true,
    busy: true,
    error: true,
    floor: true,
    coins: true,
    relics: true,
    meta: true,
    payout: true,
    savedRun: true,
    daily: true,
    dailyAvailable: true,
    isDaily: true,
    ascension: true,
    phased: true,
    pacts: true,
    draftPool: true,
    choices: true,
    rewards: true,
    shop: true,
    setup: true,
    toast: true,
    toastParams: true,
    itemChoice: true,
    relicList: true,
    partyView: true,
    partyMembers: true,
  },
  stored: ['pv:spire:', 'pv:world:caught', 'pv:world:shiny', 'pv:pacts:'],
};

type Run = RunTracer<SpireService>;

/* ------------------------------------------------------------------- building blocks */

const node = (type: SpireNodeType, foe: Partial<FoeSpec> = {}): SpireNode => ({
  id: `${type}-x`,
  type,
  label: type,
  icon: 'gem',
  blurb: '',
  ...(type === 'battle' || type === 'elite' || type === 'boss'
    ? {
        foe: {
          name: 'Rex',
          species: [10, 11],
          level: 40,
          aiTier: 'strong',
          boss: type === 'boss',
          ...(type === 'elite' ? { elite: true, items: ['life-orb', 'leftovers'] } : {}),
          ...foe,
        },
      }
    : {}),
});

const CHIMERA: Partial<FoeSpec> = { fusion: { head: 6, body: 150 } };

const reward = (kind: RewardOption['kind'], payload: string | number): RewardOption => ({
  kind,
  label: kind,
  icon: 'gem',
  blurb: '',
  payload,
});

const ITEMS: readonly ItemId[] = ['leftovers', 'life-orb', 'choice-band', 'lum-berry'];
const party = (size: number, items = 0): Battler[] =>
  Array.from({ length: size }, (_, i) =>
    traceMon(i * 5 + 1, 60 + i, i < items ? { item: ITEMS[i % ITEMS.length] } : {}),
  );

/** A saved climb, as this version writes it. */
const save = (over: Record<string, unknown> = {}): Record<string, unknown> => {
  const floor = (over['floor'] as number | undefined) ?? 3;
  return {
    seed: 'spire-77',
    floor,
    coins: 120,
    relics: ['swift-feather'],
    party: party(3),
    hpFraction: [1, 0.4, 0],
    choices: generateFloorChoices(floor, 'spire-77', 0, 61, { pacts: [] }),
    stage: 'map',
    ruleset: 1,
    isDaily: false,
    ascension: 0,
    ...over,
  };
};

const resume = (run: Run) => run.act('resume', (svc) => svc.resumeRun());

async function resumeSave(run: Run, over: Record<string, unknown> = {}): Promise<void> {
  await run.loadSave('spire:run', save(over));
  await resume(run);
}

const refresh = async (run: Run): Promise<void> => {
  await run.reload();
  await resume(run);
};

async function start(run: Run, opts: { daily?: boolean; pacts?: PactId[] } = {}): Promise<void> {
  await run.act('new run', (svc) => svc.newRun(opts.daily));
  await run.act('confirm starters', (svc) =>
    svc.confirmStarters(svc.draftPool().slice(0, 3), opts.pacts),
  );
}

const enter = (run: Run, where: SpireNode): Promise<void> =>
  run.act(`enter ${where.type}`, (svc) => svc.chooseNode(where));

/** Everyone keeps the given part of their HP. */
const outcome = (svc: SpireService, won: boolean, hp: (i: number) => number) => ({
  playerWon: won,
  playerFinalHp: (svc.setup()?.playerTeam ?? []).map((m, i) =>
    won ? Math.round(m.stats.hp * hp(i)) : 0,
  ),
});

const settle = (run: Run, won: boolean, hp = (i: number) => 1 - i * 0.3): Promise<void> =>
  run.act(won ? 'win' : 'lose', (svc) => svc.settle(outcome(svc, won, hp)));

const goOn = (run: Run): Promise<void> =>
  run.act('continue', (svc) => svc.onBattleFinished(outcome(svc, true, () => 1)));

async function fight(run: Run, where: SpireNode, won = true): Promise<void> {
  await enter(run, where);
  await settle(run, won);
  await goOn(run);
}

const take = (run: Run, option: RewardOption): Promise<void> =>
  run.act(`take ${option.kind} ${option.payload}`, (svc) => svc.chooseReward(option));

const skip = (run: Run) => run.act('skip the reward', (svc) => svc.skipReward());
const abandon = (run: Run) => run.act('give up', (svc) => svc.abandon());
const holder = (run: Run, i: number) => run.act(`holder ${i}`, (svc) => svc.chooseItemHolder(i));
const sell = (run: Run) => run.act('sell the item', (svc) => svc.sellPendingItem());
const coins = (run: Run, n: number) => run.act(`${n} coins`, (svc) => svc.coins.set(n));
const returnToPage = (run: Run) =>
  run.act('leave the page and return', (svc) => svc.settleAbandonedFight());

/** Buy the first entry of a kind. */
const buy = (run: Run, kind: 'item' | 'relic' | 'heal'): Promise<void> =>
  run.act(`buy ${kind}`, (svc) => {
    const entry = svc.shop().find((e) => e.kind === kind);
    return entry && svc.buy(entry);
  });

/* ------------------------------------------------------------------- random climbs */

/** One climb with chance picks: fights, rewards, shops, reloads, a lost connection. */
async function randomClimb(run: Run, seed: number): Promise<void> {
  const pick = new SeededRng(`spire script ${seed}`);
  const pacts = [[], ['iron-foes'], ['short-rations', 'no-retreat'], ['unlit-crystal']][seed % 4];
  await run.loadSave('spire:meta', {
    bestDepth: seed,
    runs: seed,
    clears: 1,
    bankedCoins: 40 * seed,
    ascension: seed % 5,
    chimeraWins: 0,
  });
  await start(run, { daily: seed % 6 === 5, pacts: pacts as PactId[] });

  for (let n = 0; n < 160; n++) {
    const phase = run.svc.phase();
    if (phase === 'won' || phase === 'lost') break;
    if (phase !== 'battle' && pick.chance(0.07)) await refresh(run);
    if (pick.chance(0.04)) await returnToPage(run);
    const step = () => randomStep(run, pick);
    if (pick.chance(0.05)) await run.offline(step);
    else await step();
  }
  await run.act('back to the hub', (svc) => svc.backToHub());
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
    case 'map': {
      const where = pick.pick(svc.choices());
      if (pick.chance(0.1))
        await run.act('press twice', (s) =>
          Promise.all([s.chooseNode(where), s.chooseNode(where)]),
        );
      else await enter(run, where);
      return;
    }
    case 'battle': {
      const left = svc.partyMembers().map(() => (pick.chance(0.15) ? 0 : pick.next()));
      await settle(run, pick.chance(0.97), (i) => left[i] ?? 1);
      if (pick.chance(0.15) && svc.savedRun()) await refresh(run);
      else await goOn(run);
      return;
    }
    case 'reward': {
      const options = svc.rewards();
      if (!options.length || pick.chance(0.08)) await skip(run);
      else await take(run, pick.pick(options));
      return;
    }
    case 'shop': {
      const affordable = svc.shop().filter((e) => e.cost <= svc.coins());
      if (affordable.length && pick.chance(0.75)) {
        const entry = pick.pick(affordable);
        await run.act(`buy ${entry.payload}`, (s) => s.buy(entry));
      } else await run.act('leave the shop', (s) => s.leaveShop());
      return;
    }
    default:
      return;
  }
}

/* ------------------------------------------------------------------- fixed scripts */

const RANDOM: TraceCase<SpireService>[] = Array.from({ length: 20 }, (_, i) => ({
  name: `random climb ${i + 1}`,
  play: (run) => randomClimb(run, i + 1),
}));

/** Every pact alone, and more than fit together (the last one is dropped). */
const PACT_SETS: readonly PactId[][] = [
  ...PACTS.map((p) => [p.id]),
  ['iron-foes', 'short-rations', 'no-retreat'],
];

const PACT_CASES: TraceCase<SpireService>[] = PACT_SETS.map((pacts) => ({
  name: `pact ${pacts.join(' + ')}`,
  play: async (run) => {
    await start(run, { pacts });
    await fight(run, run.svc.choices()[0]!);
    await take(run, reward('heal', 0.4));
    await fight(run, node('elite'));
    await skip(run);
    await enter(run, node('rest'));
    await refresh(run);
    await run.loadSave('spire:run', { ...(run.stored('spire:run') as object), floor: 5 });
    await resume(run);
    await fight(run, node('boss')); // the seal
    await refresh(run);
    await abandon(run);
  },
}));

const FIXED: TraceCase<SpireService>[] = [
  {
    name: 'daily climbs',
    play: async (run) => {
      await start(run, { daily: true, pacts: ['iron-foes'] }); // no pacts on a daily
      await fight(run, run.svc.choices()[0]!);
      await refresh(run);
      await take(run, reward('coins', 70));
      await fight(run, run.svc.choices()[0]!, false);
      await run.act('daily again', (svc) => svc.newRun(true));
      await run.laterBy(1);
      await start(run, { daily: true }); // streak 2
      await abandon(run);
      await run.laterBy(3);
      await run.act('daily, only drafted', (svc) => svc.newRun(true));
      await run.act('back', (svc) => svc.abandon());
      await start(run, { daily: true }); // streak 1 again
      await skip(run);
      await run.reload();
      await run.act('give up the saved climb', (svc) => svc.abandonSavedRun());
    },
  },
  {
    name: 'daily climb past midnight',
    play: async (run) => {
      await run.act('daily draft', (svc) => svc.newRun(true));
      await run.laterBy(1);
      await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool().slice(0, 2)));
      await take(run, reward('coins', 50));
      await refresh(run);
      await abandon(run); // paid today, booked on the day it began
      await start(run, { daily: true });
      await abandon(run);
      // Two tabs drafted, the other one started first.
      await run.laterBy(1);
      await run.act('daily draft', (svc) => svc.newRun(true));
      await run.act('started in between', (svc) =>
        svc.daily.update((d) => ({ ...d, key: '2026-12-25' })),
      );
      await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool()));
    },
  },
  {
    name: 'daily climbs on a page that stays open',
    play: async (run) => {
      await start(run, { daily: true });
      await abandon(run);
      await run.midnightUnnoticed();
      await start(run, { daily: true }); // the climb of the new day
      await take(run, reward('coins', 30));

      // Given up on a later day: booked on the day it began.
      await run.laterBy(1);
      await run.reload();
      await run.act('give up the climb of yesterday', (svc) => svc.abandonSavedRun());

      // Saves without their day belong to the day they are touched on.
      await start(run, { daily: true });
      await abandon(run);
      await run.loadSave('spire:run', save({ isDaily: true, floor: 9 }));
      await run.midnightUnnoticed();
      await run.act('give up the old daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('spire:run', save({ isDaily: true, floor: 9 }));
      await run.midnightUnnoticed();
      await resume(run);
      await enter(run, node('rest'));
      await abandon(run);

      // Drafted in two tabs: the other one spent that day, whatever day it is by now.
      await run.act('daily draft', (svc) => svc.newRun(true));
      await run.act('started in between', (svc) => {
        const key = new Date().toISOString().slice(0, 10);
        svc.daily.update((d) => ({ ...d, key }));
      });
      await run.midnightUnnoticed();
      await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool()));
    },
  },
  {
    name: 'the whole climb, twice a day',
    play: async (run) => {
      for (const extra of [0, 45]) {
        await start(run);
        await take(run, reward('coins', 100 + extra));
        while (run.svc.phase() === 'map') {
          if (run.svc.floor() % 5 === 0) {
            await fight(run, run.svc.choices()[0]!);
            await skip(run);
          } else await enter(run, run.svc.choices().at(-1)!);
          if (run.svc.phase() === 'shop') await run.act('leave', (svc) => svc.leaveShop());
        }
        await abandon(run); // from the summary: back to the start
      }
      await run.reload();
    },
  },
  {
    name: 'chimera with room in the party',
    play: async (run) => {
      await resumeSave(run, { floor: 10 });
      await fight(run, node('boss', CHIMERA));
      await refresh(run); // still there
      await take(run, run.svc.rewards()[0]!);
      await fight(run, node('boss', { ...CHIMERA, level: 43, baseLevel: 40 }));
      await take(run, run.svc.rewards()[0]!);
      await fight(run, node('boss', CHIMERA));
      await skip(run);
      await fight(run, node('battle')); // forgotten by now
      await refresh(run);
    },
  },
  {
    name: 'chimera with a full party',
    play: async (run) => {
      await resumeSave(run, { party: party(6), hpFraction: [1, 1, 0.5, 0, 0, 1] });
      await fight(run, node('boss', CHIMERA));
      await take(run, run.svc.rewards()[0]!);
      await take(run, reward('mon', 200)); // a recruit is turned into coins as well
      await fight(run, node('boss', CHIMERA), false);
    },
  },
  {
    name: 'items for a full party',
    play: async (run) => {
      await resumeSave(run, { party: party(3, 2) });
      await take(run, reward('item', 'choice-scarf')); // the last free hand
      await take(run, reward('item', 'sitrus-berry'));
      await run.act('nothing else goes on meanwhile', (svc) => {
        svc.skipReward();
        svc.leaveShop();
        return svc.chooseReward(reward('coins', 500));
      });
      await holder(run, -1);
      await holder(run, 3);
      await holder(run, 1);
      await take(run, reward('item', 'muscle-band'));
      await refresh(run);
      await sell(run);
      await sell(run); // nothing left to sell
      await holder(run, 0);
      await coins(run, 900);
      await enter(run, node('shop'));
      await buy(run, 'item');
      await buy(run, 'heal'); // waits
      await refresh(run);
      await holder(run, 0);
      await buy(run, 'item');
      await sell(run);
      await buy(run, 'heal');
      await refresh(run);
      await run.act('leave the shop', (svc) => svc.leaveShop());
      await take(run, reward('relic', 'lucky-coin'));
      await take(run, reward('item', 'lum-berry'));
      await sell(run); // for more coins
      await take(run, reward('item', 'lum-berry'));
      await abandon(run);
    },
  },
  {
    name: 'relics',
    play: async (run) => {
      await start(run);
      await take(run, reward('relic', 'focus-charm'));
      await take(run, reward('relic', 'focus-charm'));
      await take(run, reward('relic', 'lucky-coin'));
      await take(run, reward('relic', 'lucky-coin')); // the refund grows with it
      await enter(run, node('treasure'));
      await coins(run, 900);
      await enter(run, node('shop'));
      await buy(run, 'relic');
      await refresh(run); // the same stock is left
      await run.act('leave the shop', (svc) => svc.leaveShop());
      await take(run, reward('relic', 'vitamin-boost'));
      await fight(run, node('battle')); // HP of the stronger team and back
      await skip(run);
      await fight(run, node('battle'));
      await resumeSave(run, { relics: RELICS.map((r) => r.id), hpFraction: [0, 0.2, 1] });
      await enter(run, node('treasure')); // only coins are left
      await fight(run, node('elite'));
      await skip(run);
      await enter(run, node('shop'));
    },
  },
  {
    name: 'events, rests and rich shops',
    play: async (run) => {
      for (const held of [0, 3]) {
        for (let floor = 1; floor <= 8; floor++) {
          await resumeSave(run, { floor, party: party(3, held) });
          await enter(run, node('event'));
        }
      }
      await enter(run, node('rest'));
      await enter(run, node('shop'));
      await run.act('too poor', (svc) => {
        svc.coins.set(3);
        return svc.buy(svc.shop()[0]!);
      });
      await coins(run, 5000);
      while (run.svc.shop().length) {
        await run.act('buy the next', (svc) => svc.buy(svc.shop()[0]!));
        if (run.svc.itemChoice()) await holder(run, 2);
      }
      await run.act('leave the shop', (svc) => svc.leaveShop());
    },
  },
  {
    name: 'recruits',
    play: async (run) => {
      await resumeSave(run, { party: party(4) });
      await run.act('a shop with recruits', (svc) => svc.chooseNode(node('shop')));
      const mon = (dex: number, cost: number) =>
        ({ kind: 'mon', label: '', icon: 'gem', cost, payload: dex }) as const;
      await run.act('stock', (svc) => {
        svc.coins.set(500);
        svc.shop.set([mon(300, 50), mon(301, 60), mon(302, 70), mon(303, 80)]);
      });
      await run.offline(() => run.act('buy, offline', (svc) => svc.buy(svc.shop()[0]!)));
      await run.act('buy twice at once', (svc) => {
        const [first, second] = svc.shop();
        return Promise.all([svc.buy(first!), svc.buy(second!)]);
      });
      await run.act('buy', (svc) => svc.buy(svc.shop()[0]!));
      await run.act('buy, full', (svc) => svc.buy(svc.shop()[0]!));
      await run.act('leave the shop', (svc) => svc.leaveShop());
    },
  },
  {
    name: 'failed downloads',
    play: async (run) => {
      await run.offline(async () => {
        await run.act('new run, offline', (svc) => svc.newRun());
        await run.act('daily, offline', (svc) => svc.newRun(true));
      });
      await start(run, { daily: true }); // not spent by the failure
      await run.offline(() => enter(run, node('battle')));
      await run.offline(() => enter(run, node('boss', CHIMERA)));
      await enter(run, node('battle'));
      await settle(run, true);
      await run.offline(() => goOn(run)); // recruits become coins
      await run.offline(() => take(run, reward('mon', 40)));
      await take(run, reward('mon', 41));
      await abandon(run);
    },
  },
  {
    name: 'giving up in every phase',
    play: async (run) => {
      const places: readonly ((run: Run) => Promise<unknown>)[] = [
        () => Promise.resolve(),
        (r) => enter(r, node('battle')),
        async (r) => {
          await enter(r, node('battle'));
          await settle(r, true);
        },
        async (r) => {
          await enter(r, node('battle'));
          await settle(r, false);
        },
        (r) => fight(r, node('elite')),
        async (r) => {
          await take(r, reward('item', 'lum-berry'));
          await take(r, reward('item', 'lum-berry'));
          await take(r, reward('item', 'lum-berry'));
          await take(r, reward('item', 'life-orb'));
        },
        (r) => enter(r, node('shop')),
      ];
      await run.act('give up before a run', (svc) => svc.abandon());
      await run.act('new run', (svc) => svc.newRun());
      await run.act('give up the draft', (svc) => svc.abandon());
      for (const [i, go] of places.entries()) {
        await start(run);
        await take(run, reward('coins', 20 + i * 15));
        await go(run);
        await abandon(run);
        if (i % 2)
          await abandon(run); // and away from the summary
        else await run.act('back to the hub', (svc) => svc.backToHub());
      }
      // A decided fight must not reach into the next run.
      for (const won of [true, false]) {
        await start(run);
        await enter(run, node('battle'));
        await settle(run, won);
        if (won) await abandon(run);
        else await run.act('back to the hub', (svc) => svc.backToHub());
        await start(run);
        if (won) await goOn(run); // a second press on the button of the old fight
        await abandon(run);
      }
    },
  },
  {
    name: 'giving up a saved climb',
    play: async (run) => {
      await run.act('nothing is saved', (svc) => {
        svc.abandonSavedRun();
        svc.resumeRun();
        svc.confirmStarters([]);
      });
      for (const stage of ['map', 'battle', 'reward', 'shop']) {
        await run.loadSave('spire:run', save({ stage, floor: 4, coins: 90 }));
        await run.act(`give up in ${stage}`, (svc) => svc.abandonSavedRun());
      }
      await run.act('daily draft', (svc) => svc.newRun(true));
      await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool().slice(0, 1)));
      await take(run, reward('coins', 130));
      await run.reload();
      await run.act('give up the daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('spire:run', save({ isDaily: true, floor: 9 })); // without its day
      await run.act('give up the old daily', (svc) => svc.abandonSavedRun());
      await run.loadSave('spire:run', save());
      const draft = run.downloads.hold();
      await run.act('new run, slow', (svc) => svc.newRun());
      await run.act('give up the saved one meanwhile', (svc) => svc.abandonSavedRun());
      await run.act('the draft arrives', draft);
    },
  },
  {
    name: 'leaving a fight',
    play: async (run) => {
      await start(run);
      await returnToPage(run); // nothing to lose on the map
      await coins(run, 33);
      await enter(run, node('battle'));
      await returnToPage(run);
      await start(run);
      await fight(run, node('battle'));
      await skip(run);
      await enter(run, node('elite'));
      await settle(run, true);
      await settle(run, false); // decided already
      await returnToPage(run); // keeps the win
      await skip(run);
      await enter(run, node('battle'));
      await settle(run, false);
      await returnToPage(run);
      await returnToPage(run);
      await start(run, { daily: true });
      await enter(run, node('battle'));
      await refresh(run); // a reload in the middle is a loss
      await run.act('continue without a fight', (svc) =>
        svc.onBattleFinished({ playerWon: true, playerFinalHp: [1] }),
      );
    },
  },
  {
    name: 'reload on the victory screen',
    play: async (run) => {
      await start(run);
      for (const where of [node('battle'), node('elite'), node('boss'), node('boss', CHIMERA)]) {
        await enter(run, where);
        await settle(run, true, (i) => (i === 1 ? 0 : 0.37));
        await refresh(run);
        await refresh(run);
        await take(run, run.svc.rewards()[0]!);
        while (run.svc.itemChoice()) await holder(run, 0);
      }
      await enter(run, node('battle'));
      await settle(run, false);
      await run.reload();
    },
  },
  {
    name: 'late answers',
    play: async (run) => {
      // A draft that arrives after the player went back, while the next one still loads.
      const first = run.downloads.hold();
      await run.act('new run, slow', (svc) => svc.newRun());
      await run.act('back to the hub', (svc) => svc.backToHub());
      const second = run.downloads.hold();
      await run.act('new daily, slow', (svc) => svc.newRun(true));
      await run.act('the old draft arrives', first);
      await run.act('the new draft arrives', second);
      const third = run.downloads.hold();
      await run.act('new daily, slow', (svc) => svc.newRun(true));
      await abandon(run);
      await run.act('the draft arrives', third);
      await run.act('new daily', (svc) => svc.newRun(true));
      await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool().slice(0, 3)));

      // Name, number of downloads in a row, the way there, the action.
      const stay = () => Promise.resolve();
      const actions: readonly [
        string,
        number,
        (r: Run) => Promise<unknown>,
        (svc: SpireService) => unknown,
      ][] = [
        ['a challenger', 1, stay, (svc) => svc.chooseNode(node('battle'))],
        [
          'a chimera',
          3,
          stay,
          (svc) => svc.chooseNode(node('boss', { ...CHIMERA, baseLevel: 38 })),
        ],
        ['a recruit', 1, stay, (svc) => svc.chooseReward(reward('mon', 77))],
        [
          'a recruit in the shop',
          1,
          async (r) => {
            await enter(r, node('shop'));
            await coins(r, 400);
          },
          (svc) => svc.buy({ kind: 'mon', label: '', icon: 'gem', cost: 50, payload: 88 }),
        ],
      ];
      for (const [name, parts, before, action] of actions) {
        // Given up before each part, and the old rest arrives before and after the new draft.
        for (let arrived = 0; arrived < parts; arrived++) {
          for (const oldFirst of [true, false]) {
            await before(run);
            const slow = run.downloads.hold();
            await run.act(`${name}, slow`, action);
            await run.act('press on', (svc) => {
              svc.skipReward();
              svc.leaveShop();
              return Promise.all([
                svc.chooseReward(reward('coins', 9)),
                svc.buy({ kind: 'heal', label: '', icon: 'gem', cost: 0, payload: 1 }),
                svc.chooseNode(node('rest')),
              ]);
            });
            const late = await run.partsArrive(name, slow, arrived);
            await abandon(run);
            const draft = run.downloads.hold();
            await run.act('new run, slow', (svc) => svc.newRun());
            const oldArrives = async () => {
              const rest = await run.partsArrive(name, late, parts - arrived);
              await run.act('nothing is left of it', rest);
            };
            if (oldFirst) await oldArrives();
            await run.act('the draft arrives', draft);
            await run.act('confirm', (svc) => svc.confirmStarters(svc.draftPool().slice(0, 2)));
            if (!oldFirst) {
              // Not even a fight that is decided, but not left yet, may notice it.
              await enter(run, node('battle'));
              await settle(run, true);
              await oldArrives();
              await goOn(run);
              await skip(run);
            }
          }
        }
      }

      // Recruits get their names while the player is on the way already.
      await enter(run, node('elite'));
      await settle(run, true);
      const names = run.downloads.hold();
      await goOn(run);
      await skip(run);
      await run.act('the names arrive', names);

      // The second half of a chimera fight, given up between the two downloads.
      const foe = run.downloads.hold();
      await run.act('a chimera, slow', (svc) =>
        svc.chooseNode(node('boss', { ...CHIMERA, baseLevel: 38 })),
      );
      await run.act('go on from the save', (svc) => svc.resumeRun());
      await run.act('the chimera arrives', foe);
    },
  },
  {
    name: 'late answers of a climb that was given up',
    play: async (run) => {
      // The foes, their chimera and the one to tame load one after the other.
      for (const arrived of [1, 2]) {
        await start(run);
        const slow = run.downloads.hold();
        await run.act('a chimera, slow', (svc) =>
          svc.chooseNode(node('boss', { ...CHIMERA, baseLevel: 38 })),
        );
        const next = await run.partsArrive('the chimera', slow, arrived);
        await abandon(run);
        await run.act('the next part arrives', next);
      }

      const actions: readonly [string, (svc: SpireService) => unknown][] = [
        ['a challenger', (svc) => svc.chooseNode(node('battle'))],
        ['a recruit', (svc) => svc.chooseReward(reward('mon', 77))],
      ];
      for (const [name, action] of actions) {
        await start(run);
        const late = run.downloads.hold();
        await run.offline(() => run.act(`${name}, slow and offline`, action));
        await abandon(run);
        await run.act(`${name} fails`, late);
      }

      // The names of the recruits: the draft of the next climb must not get them.
      for (const offline of [false, true]) {
        await resumeSave(run, { stage: 'reward', floor: 4, seed: 'spire-6' });
        await run.reload();
        const names = run.downloads.hold();
        if (offline) await run.offline(() => resume(run));
        else await resume(run);
        await abandon(run);
        await run.act('the names arrive', names);
      }
      const draft = run.downloads.hold();
      await run.offline(() => run.act('new run, slow and offline', (svc) => svc.newRun()));
      await run.act('back to the hub', (svc) => svc.backToHub());
      await run.act('the draft fails', draft);
    },
  },
  {
    name: 'saves of older versions',
    play: async (run) => {
      const old = {
        seed: 'spire-1',
        floor: 4,
        coins: 12,
        relics: ['lucky-coin', 'gone-relic'],
        party: party(2, 2),
        choices: [{ id: 'rest-4', type: 'rest' }, node('battle')],
      };
      const versions: readonly object[] = [
        old, // no stage, no HP
        { ...old, hpFraction: [0.5], stage: 'battle' },
        { ...old, stage: 'battle', pendingItem: { item: 'lum-berry' } },
        { ...old, stage: 'reward' },
        { ...old, stage: 'reward', rewardFor: 'elite', ascension: 3 },
        { ...old, stage: 'reward', pendingItem: { item: 'lum-berry' } },
        { ...old, stage: 'shop' },
        { ...old, stage: 'shop', shopStock: [1], pendingItem: { item: 'lum-berry', then: 'stay' } },
        { ...old, isDaily: true, ascension: 4, pacts: ['iron-foes'] },
      ];
      for (const version of versions) {
        await run.loadSave('spire:run', version);
        await resume(run);
        if (run.svc.itemChoice()) await holder(run, 1);
        if (run.svc.phase() === 'shop') await run.act('leave', (svc) => svc.leaveShop());
        if (run.svc.phase() === 'reward') await skip(run);
        if (run.svc.phase() === 'map') await fight(run, node('boss'));
        await refresh(run);
      }
      await run.loadSave('spire:run', { ...old, party: [] }); // damaged
      await resume(run);
      await run.loadSave('spire:meta', { bestDepth: 5, runs: 9, bankedCoins: 5000 });
      await run.loadSave('spire:daily', { key: '2026-12-22', best: 7, streak: 4, days: 'x' });
      await start(run, { daily: true });
      await abandon(run);
    },
  },
  {
    name: 'a full storage',
    play: async (run) => {
      await start(run, { daily: true });
      await run.storageFull(async () => {
        await fight(run, node('boss', CHIMERA));
        await take(run, reward('mon', 25));
        await take(run, reward('coins', 60));
        await abandon(run);
        await start(run);
        await take(run, reward('coins', 200));
        await abandon(run);
      });
      await start(run);
      await take(run, reward('coins', 220));
      await abandon(run);
      await run.reload();
    },
  },
  {
    name: 'another tab',
    play: async (run) => {
      await start(run);
      const other = { bestDepth: 15, runs: 4, clears: 2, ascension: 2, bankedCoins: 700 };
      run.writeElsewhere('spire:meta', { ...other, chimeraWins: 1 });
      run.writeElsewhere('world:caught', [1, 2, 3]);
      run.writeElsewhere('pacts:earned', ['odyssey:iron-foes:10']);
      await fight(run, node('boss', CHIMERA));
      await take(run, reward('mon', 25));
      run.writeElsewhere('spire:meta', { ...other, chimeraWins: 6 });
      await abandon(run);
      await start(run); // on the ascension of the other tab
      await abandon(run);
    },
  },
];

traceSuite({
  mode: MODE,
  cases: [...RANDOM, ...PACT_CASES, ...FIXED],
  path: 'src/app/features/spire/run-trace.hashes.json',
  expected,
  reached: [
    ...['setup', 'map', 'battle', 'reward', 'shop', 'won', 'lost'],
    'Today’s daily climb is done — come back tomorrow.',
    'Could not prepare the spire. Try again.',
    'The challenger never showed. Try the floor again.',
    'You left the fight — it counts as a loss.',
    'Your party rests and recovers.',
    'You already own {0} — it was turned into coins.',
    'Relic gained: {0}',
    'You find a cache of coins.',
    'A hidden spring restores your party.',
    'A wandering merchant gifts {0} to {1}.',
    'A wandering merchant leaves you some coins.',
    'Sold {0} for coins.',
    '{0} swapped {1} for {2}.',
    '{0} now holds {1}.',
    '{0} joined your party!',
    '{0} was tamed and joined your party!',
    'Party full — the chimera dissolves into coins.',
    'Party full — recruit converted to coins.',
    'The recruit got lost on the way — you get coins instead.',
    'The recruit got lost on the way — coins refunded.',
  ],
});
