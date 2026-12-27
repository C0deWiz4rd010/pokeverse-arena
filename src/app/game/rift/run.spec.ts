import { BOON_IDS } from './boons';
import { kitOf } from './kit';
import { buildMap } from './map';
import { applyOffer } from './offers';
import { RIDDLE_SPARKS } from './rewards';
import { riddleOf } from './riddle';
import {
  BUY_HEAL,
  COUNT_MOST,
  PRICES,
  REWARDS,
  healOf,
  heroSpec,
  maxHpOf,
  newRun,
  offersOf,
  reduceRun,
  rerollPrice,
  restBoons,
  rewardOf,
  roomOf,
} from './run';
import type { Assist, Perks, RiftAction, RiftState, RoomKind } from './types';

const PIKACHU = 25;
const NO_HELP: Assist = { tempo: 100, warnPct: 100, damagePct: 100 };
const NO_PERKS: Perks = { hp: 0, rerolls: 0, sparks: 0, items: [] };
const START = {
  species: PIKACHU,
  risk: 0,
  assist: NO_HELP,
  perks: NO_PERKS,
  daily: false,
} as const;
const MAX = kitOf(PIKACHU)!.stats.hp;

type Phase = RiftState['phase'];

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

/** A seed whose first special room has this kind behind a door, and the number of the door. */
function seedWith(kind: RoomKind): { seed: string; door: number } {
  for (let i = 0; ; i++) {
    const door = buildMap(`run ${i}`).doors[2]!.indexOf(kind);
    if (door >= 0) return { seed: `run ${i}`, door };
  }
}

const SEEDS = {
  shop: seedWith('shop'),
  rest: seedWith('rest'),
  riddle: seedWith('riddle'),
} as const;

/** A state in this phase with some Sparks; special rooms are room 2, everything else is room 0. */
function at(phase: Phase, change: Partial<RiftState> = {}): { s: RiftState; seed: string } {
  const special = phase === 'shop' || phase === 'rest' || phase === 'riddle' ? SEEDS[phase] : null;
  const place = special ? { room: 2, path: [0, 0, special.door] } : {};
  const s: RiftState = { ...newRun(START), phase, rev: 7, sparks: 100, ...place, ...change };
  return { s: freeze(s), seed: special?.seed ?? SEEDS.shop.seed };
}

/** Does it and expects that it counts: `rev` goes up by one and nothing old changes. */
function does({ s, seed }: { s: RiftState; seed: string }, a: RiftAction): RiftState {
  const next = reduceRun(s, a, seed);
  expect(next, JSON.stringify(a)).not.toBe(s);
  expect(next.rev).toBe(s.rev + 1);
  return next;
}

function refuses({ s, seed }: { s: RiftState; seed: string }, a: RiftAction): void {
  expect(reduceRun(s, a, seed), `${s.phase} ${JSON.stringify(a)}`).toBe(s);
}

const CLEARED = { t: 'cleared', hp: 50, revived: false, ticks: 1800, kills: 12 } as const;

/* ---------------------------------------------------------------- the table */

describe('phase and action', () => {
  const actions = {
    cleared: CLEARED,
    down: { t: 'down', ticks: 900, kills: 3 },
    door: { t: 'door', i: 1 },
    pick: { t: 'pick', i: 0 },
    buy: { t: 'buy', i: 0 },
    rest: { t: 'rest', i: 0 },
    answer: { t: 'answer', i: 0 },
    reroll: { t: 'reroll' },
    skip: { t: 'skip' },
    resume: { t: 'resume' },
    quit: { t: 'quit' },
    assist: { t: 'assist', assist: { ...NO_HELP, tempo: 85 } },
  } as const satisfies Record<string, RiftAction>;

  /** The phase that follows; whatever is missing is refused. */
  const table: Record<Phase, Partial<Record<keyof typeof actions, readonly Phase[]>>> = {
    room: {
      cleared: ['offer'],
      down: ['end'],
      resume: ['room'],
      quit: ['end'],
      assist: ['room'],
    },
    offer: { pick: ['fork'], reroll: ['offer'], quit: ['end'], assist: ['offer'] },
    fork: { door: ['room'], quit: ['end'], assist: ['fork'] },
    shop: { buy: ['shop'], reroll: ['shop'], skip: ['fork'], quit: ['end'], assist: ['shop'] },
    rest: { rest: ['fork'], skip: ['fork'], quit: ['end'], assist: ['rest'] },
    riddle: { answer: ['offer', 'fork'], quit: ['end'], assist: ['riddle'] },
    end: {},
  };

  for (const [phase, fitting] of Object.entries(table) as [Phase, (typeof table)[Phase]][]) {
    for (const [name, action] of Object.entries(actions) as [keyof typeof actions, RiftAction][]) {
      const next = fitting[name];
      it(`${phase} + ${name} ${next ? `leads to ${next.join(' or ')}` : 'changes nothing'}`, () => {
        if (next) expect(next).toContain(does(at(phase), action).phase);
        else refuses(at(phase), action);
      });
    }
  }

  it('counts time and foes of the fight that is given up, and of no other room', () => {
    const quit = { t: 'quit', ticks: 720, kills: 9 } as const;
    const before = { ticks: 100, kills: 5 };
    expect(does(at('room', before), quit)).toMatchObject({ ticks: 820, kills: 14 });
    // They were counted when the fight was over.
    for (const phase of ['offer', 'fork', 'shop'] as const) {
      expect(does(at(phase, before), quit)).toMatchObject(before);
    }
  });

  it('refuses a number that points nowhere', () => {
    for (const i of [-1, 0.5, 4, 99, NaN, Infinity]) {
      refuses(at('fork'), { t: 'door', i });
      refuses(at('offer'), { t: 'pick', i });
      refuses(at('shop'), { t: 'buy', i });
      refuses(at('rest'), { t: 'rest', i });
      refuses(at('riddle'), { t: 'answer', i });
    }
    refuses(at('offer'), { t: 'pick', i: 3 });
    refuses(at('fork'), { t: 'door', i: 2 });
    refuses(at('riddle'), { t: 'answer', i: 3 });
  });

  it('refuses an action nobody knows', () => {
    refuses(at('room'), { t: 'win' } as unknown as RiftAction);
  });
});

/* --------------------------------------------------------------- the course */

describe('a new run', () => {
  it('stands in the first room with full HP', () => {
    const s = newRun(START);
    expect(s).toMatchObject({ rev: 0, phase: 'room', room: 0, path: [0], hp: MAX, sparks: 0 });
    expect(s.eased).toEqual(NO_HELP);
    expect(roomOf(s, 'a')).toMatchObject({ room: 0, kind: 'fight', risk: 0, warnPct: 100 });
  });

  it('gets what the camp adds, and remembers the help from the start', () => {
    const assist: Assist = { tempo: 85, warnPct: 130, damagePct: 70 };
    const s = newRun({ ...START, assist, perks: { hp: 2, rerolls: 0, sparks: 3, items: [] } });
    expect(s.sparks).toBe(30);
    expect(s.hp).toBe(Math.floor((MAX * 110) / 100));
    expect(s.hp).toBe(maxHpOf(s));
    expect(s.eased).toEqual(assist);
    expect(roomOf(s, 'a').warnPct).toBe(130);
  });

  it('cannot start with a Pokémon that has no kit', () => {
    expect(() => newRun({ ...START, species: 9999 })).toThrow('9999');
  });
});

describe('the way through a zone', () => {
  it('goes fight, door, special, door, boss and straight into the next zone', () => {
    const { seed, door } = SEEDS.rest;
    const act = (s: RiftState, a: RiftAction): RiftState => does({ s: freeze(s), seed }, a);
    let s = act(newRun(START), CLEARED);
    s = act(s, { t: 'pick', i: 0 });
    // Still in the room that is done.
    expect(s).toMatchObject({ phase: 'fork', room: 0, path: [0] });
    s = act(s, { t: 'door', i: 1 });
    expect(s).toMatchObject({ phase: 'room', room: 1, path: [0, 1] });
    s = act(act(s, CLEARED), { t: 'pick', i: 1 });
    s = act(s, { t: 'door', i: door });
    expect(s).toMatchObject({ phase: 'rest', room: 2 });
    s = act(s, { t: 'rest', i: 0 });
    s = act(s, { t: 'door', i: 0 });
    expect(s).toMatchObject({ phase: 'room', room: 3 });
    // Only one door leads to the boss, and only one into the next zone.
    s = act(act(s, CLEARED), { t: 'pick', i: 2 });
    expect(s).toMatchObject({ phase: 'room', room: 4, path: [0, 1, door, 0, 0] });
    expect(roomOf(s, seed).kind).toBe('boss');
    s = act(act(s, CLEARED), { t: 'pick', i: 0 });
    expect(s).toMatchObject({ phase: 'room', room: 5 });
    expect(roomOf(s, seed).zone).toBe(1);
  });

  it('ends with the last boss, without another offer', () => {
    const path = Array.from({ length: 15 }, () => 0);
    const s = does(at('room', { room: 14, path }), CLEARED);
    expect(s).toMatchObject({ phase: 'end', won: true, hp: 50, sparks: 130, shards: 25 });
  });
});

describe('a cleared room', () => {
  it.each([
    [0, 'fight', 10, 2],
    [1, 'fight', 10, 2],
    [1, 'elite', 20, 4],
    [4, 'boss', 30, 5],
    [9, 'boss', 30, 15],
    [13, 'elite', 20, 4],
    [14, 'boss', 30, 25],
  ] as const)('room %i, %s: %i Sparks and %i shards', (room, kind, sparks, shards) => {
    const { seed } = SEEDS.shop;
    const path = Array.from({ length: room }, () => 0);
    path.push(buildMap(seed).doors[room]!.indexOf(kind));
    const s = does(at('room', { room, path, sparks: 5, shards: 8 }), CLEARED);
    expect(s).toMatchObject({ sparks: 5 + sparks, shards: 8 + shards });
    expect(rewardOf(kind, room)).toEqual({ sparks, shards });
  });

  it('adds up time and defeated foes', () => {
    const s = does(at('room', { ticks: 100, kills: 5 }), CLEARED);
    expect(s).toMatchObject({ hp: 50, ticks: 1900, kills: 17 });
    expect(
      does(at('room', { ticks: 100, kills: 5 }), { t: 'down', ticks: 9, kills: 1 }),
    ).toMatchObject({
      phase: 'end',
      won: false,
      hp: 0,
      ticks: 109,
      kills: 6,
      sparks: 100,
      shards: 0,
    });
  });

  it.each([
    [0, 1],
    [-5, 1],
    [NaN, 1],
    [50.9, 50],
    [9999, MAX],
    [Infinity, MAX],
  ])('with %d HP goes on with %i', (hp, expected) => {
    expect(does(at('room'), { ...CLEARED, hp }).hp).toBe(expected);
  });

  it.each([-1, NaN, Infinity, 1.5])('keeps the counters whole after %d ticks', (n) => {
    const { ticks, kills } = does(at('room'), { ...CLEARED, ticks: n, kills: n });
    for (const count of [ticks, kills]) {
      expect(Number.isInteger(count) && count >= 0 && count <= COUNT_MOST).toBe(true);
    }
  });

  it('remembers that Grass has brought you back, for the rest of the run', () => {
    const once = does(at('room'), { ...CLEARED, revived: true });
    expect(once.revived).toBe(true);
    expect(heroSpec(once).revived).toBe(true);
    expect(does(at('room', { revived: true }), CLEARED).revived).toBe(true);
    expect(does(at('room'), CLEARED).revived).toBe(false);
  });
});

/* ------------------------------------------------------------------- places */

describe('the offer', () => {
  it('gives the card that was taken', () => {
    const one = at('offer');
    const cards = offersOf(one.s, one.seed);
    cards.forEach((card, i) => {
      expect(does(one, { t: 'pick', i }).build).toEqual(applyOffer(one.s.build, card));
    });
  });

  it('heals whoever is hurt with the third card', () => {
    const one = at('offer', { hp: 20 });
    expect(offersOf(one.s, one.seed)[2]).toEqual({ t: 'heal', pct: 25 });
    expect(does(one, { t: 'pick', i: 2 }).hp).toBe(20 + Math.floor(MAX / 4));
  });

  it('is new for 10 Sparks, and for nothing as often as the camp says', () => {
    const perks: Perks = { ...NO_PERKS, rerolls: 2 };
    const one = at('offer', { perks, sparks: 15 });
    const act = (s: RiftState) => does({ s: freeze(s), seed: one.seed }, { t: 'reroll' });
    expect(rerollPrice(one.s)).toBe(0);
    const second = act(act(one.s));
    expect(second).toMatchObject({ sparks: 15, rerolled: 2 });
    expect(rerollPrice(second)).toBe(PRICES.reroll);
    const third = act(second);
    expect(third).toMatchObject({ sparks: 5, rerolled: 3 });
    expect(offersOf(third, one.seed)).not.toEqual(offersOf(second, one.seed));
    refuses({ s: third, seed: one.seed }, { t: 'reroll' });
    // At the next place they are free again.
    const next = does({ s: third, seed: one.seed }, { t: 'pick', i: 0 });
    expect(next.rerolled).toBe(0);
  });
});

describe('the trader', () => {
  it('never has a heal among the cards, however hurt you are', () => {
    for (let i = 0; i < 1000; i++) {
      const { s } = at('shop', { hp: 1, rerolled: i % 3 });
      const cards = offersOf(s, `shop ${i}`);
      expect(cards.map(({ t }) => t)).toEqual(['boon', 'boon', 'item']);
      expect(cards).toEqual(offersOf({ ...s, hp: MAX }, `shop ${i}`));
    }
  });

  it('sells a card for 30 and lays out new ones', () => {
    const one = at('shop', { sparks: 65 });
    const [card] = offersOf(one.s, one.seed);
    const next = does(one, { t: 'buy', i: 0 });
    expect(next).toMatchObject({ phase: 'shop', sparks: 35, rerolled: 1 });
    expect(next.build).toEqual(applyOffer(one.s.build, card));
    expect(offersOf(next, one.seed)).not.toEqual(offersOf(one.s, one.seed));
    const last = does({ s: next, seed: one.seed }, { t: 'buy', i: 2 });
    expect(last.sparks).toBe(5);
    for (const i of [0, 1, 2, BUY_HEAL]) refuses({ s: last, seed: one.seed }, { t: 'buy', i });
    refuses({ s: last, seed: one.seed }, { t: 'reroll' });
  });

  it('heals 30 % for 20 as often as the Sparks last, and leaves the cards alone', () => {
    const one = at('shop', { sparks: 45, hp: 10 });
    const third = Math.floor((MAX * 30) / 100);
    const once = does(one, { t: 'buy', i: BUY_HEAL });
    expect(once).toMatchObject({ phase: 'shop', sparks: 25, hp: 10 + third, rerolled: 0 });
    expect(offersOf(once, one.seed)).toEqual(offersOf(one.s, one.seed));
    const twice = does({ s: once, seed: one.seed }, { t: 'buy', i: BUY_HEAL });
    expect(twice).toMatchObject({ sparks: 5, hp: 10 + 2 * third });
    refuses({ s: twice, seed: one.seed }, { t: 'buy', i: BUY_HEAL });
  });

  it('takes no Sparks for nothing', () => {
    refuses(at('shop'), { t: 'buy', i: BUY_HEAL });
    // All boons at ★2 and four items: only heals are left on the table.
    const build = {
      boons: BOON_IDS.map((id) => ({ id, rank: 2 as const })),
      items: ['leftovers', 'focus-sash', 'quick-claw', 'wide-lens'] as const,
    };
    const full = at('shop', { build });
    const healthy = { ...full, s: { ...full.s, hp: maxHpOf(full.s) } };
    expect(offersOf(healthy.s, healthy.seed).map(({ t }) => t)).toEqual(['heal', 'heal', 'heal']);
    refuses(healthy, { t: 'buy', i: 0 });
    expect(does(full, { t: 'buy', i: 0 }).hp).toBeGreaterThan(full.s.hp);
  });

  it('charges for every new set of cards, whatever the camp says', () => {
    const one = at('shop', { perks: { ...NO_PERKS, rerolls: 3 }, sparks: 12 });
    expect(rerollPrice(one.s)).toBe(10);
    expect(does(one, { t: 'reroll' })).toMatchObject({ sparks: 2, rerolled: 1 });
  });
});

describe('a rest', () => {
  const build = {
    boons: [
      { id: 'fire-first', rank: 2 },
      { id: 'grass-passive', rank: 1 },
      { id: 'ice-first', rank: 1 },
    ],
    items: [],
  } as const;

  it('heals 35 %', () => {
    expect(does(at('rest', { hp: 10 }), { t: 'rest', i: 0 }).hp).toBe(
      10 + Math.floor((MAX * 35) / 100),
    );
    // Whoever misses nothing can still go on.
    expect(does(at('rest'), { t: 'rest', i: 0 }).hp).toBe(MAX);
  });

  it('or raises the n-th boon that is at ★1', () => {
    const one = at('rest', { build });
    expect(restBoons(one.s).map(({ id }) => id)).toEqual(['grass-passive', 'ice-first']);
    expect(does(one, { t: 'rest', i: 2 }).build.boons[2]).toEqual({ id: 'ice-first', rank: 2 });
    refuses(one, { t: 'rest', i: 3 });
    refuses(at('rest'), { t: 'rest', i: 1 });
  });

  it('gives the HP that a higher maximum adds', () => {
    const one = at('rest', { build, hp: 40 });
    const next = does(one, { t: 'rest', i: 1 });
    expect(maxHpOf(next)).toBeGreaterThan(maxHpOf(one.s));
    expect(next.hp - 40).toBe(maxHpOf(next) - maxHpOf(one.s));
  });
});

describe('a riddle', () => {
  const one = at('riddle');
  const { right } = riddleOf(one.s, one.seed);

  it('leads to an offer in the same room when the answer is right', () => {
    const next = does(one, { t: 'answer', i: right });
    expect(next).toMatchObject({ phase: 'offer', room: 2, sparks: 100 });
    expect(does({ s: next, seed: one.seed }, { t: 'pick', i: 0 }).phase).toBe('fork');
  });

  it('comforts with 10 Sparks when it is wrong', () => {
    for (const i of [0, 1, 2].filter((n) => n !== right)) {
      expect(does(one, { t: 'answer', i })).toMatchObject({
        phase: 'fork',
        room: 2,
        sparks: 100 + RIDDLE_SPARKS,
      });
    }
  });
});

/* ------------------------------------------------------------------- healing */

describe('a heal', () => {
  const s = at('rest', { hp: 50 }).s;

  it('is a part of the maximum, at least 1 and never more than is missing', () => {
    expect(healOf(s, 30)).toBe(Math.floor((MAX * 30) / 100));
    expect(healOf(s, 0)).toBe(1);
    expect(healOf({ ...s, hp: MAX - 3 }, 30)).toBe(3);
    expect(healOf({ ...s, hp: MAX }, 30)).toBe(0);
  });

  it('counts the bonus of Grass and the penalty of risk 4', () => {
    const boons = (['grass-first', 'grass-dodge'] as const).map((id) => ({ id, rank: 1 as const }));
    expect(healOf({ ...s, build: { boons, items: [] } }, 30)).toBe(Math.floor((MAX * 33) / 100));
    expect(healOf({ ...s, risk: 4 }, 30)).toBe(Math.floor((MAX * 15) / 100));
  });
});

describe('the hero of a room', () => {
  it('carries HP, build and help into it', () => {
    const hero = heroSpec({
      ...newRun({ ...START, assist: { ...NO_HELP, damagePct: 40 } }),
      hp: 33,
      build: { boons: [{ id: 'rock-passive', rank: 1 }], items: ['wide-lens'] },
    });
    expect(hero).toMatchObject({ species: PIKACHU, hp: 33, revived: false });
    expect(hero.mods).toMatchObject({ takenPct: 36, areaPct: 120, items: ['wide-lens'] });
    expect(hero.moves).toHaveLength(4);
  });

  it('has no fight in a special room', () => {
    const { s, seed } = at('shop');
    expect(() => roomOf(s, seed)).toThrow('shop');
    refuses({ s: freeze({ ...s, phase: 'room' }), seed }, CLEARED);
  });
});

/* ----------------------------------------------------------- help, restarts */

describe('help', () => {
  const change = (s: RiftState, assist: Assist) =>
    reduceRun(freeze(s), { t: 'assist', assist }, 'a');

  it('remembers the strongest of each kind, also after it is switched off', () => {
    let s = change(newRun(START), { tempo: 70, warnPct: 100, damagePct: 70 });
    s = change(s, { tempo: 100, warnPct: 160, damagePct: 100 });
    s = change(s, { tempo: 85, warnPct: 130, damagePct: 40 });
    s = change(s, NO_HELP);
    expect(s.assist).toEqual(NO_HELP);
    expect(s.eased).toEqual({ tempo: 70, warnPct: 160, damagePct: 40 });
    expect(s.rev).toBe(4);
  });

  it('refuses the same help again and steps that do not exist', () => {
    const s = newRun(START);
    expect(change(s, { ...NO_HELP })).toBe(s);
    for (const wrong of [{ tempo: 10 }, { warnPct: 0 }, { damagePct: 55 }]) {
      expect(change(s, { ...NO_HELP, ...wrong } as unknown as Assist)).toBe(s);
    }
  });
});

describe('starting a room again after a reload', () => {
  const again = (s: RiftState) => reduceRun(freeze(s), { t: 'resume' }, 'a');

  it('is free in a free run', () => {
    let s: RiftState = { ...newRun(START), hp: 41 };
    for (let n = 1; n <= 5; n++) {
      s = again(s);
      expect(s).toMatchObject({ phase: 'room', hp: 41, restarts: n, roomRestarts: n });
    }
  });

  it('costs half the HP the second time in the Daily Run, and the run the third time', () => {
    const start: RiftState = { ...newRun({ ...START, daily: true }), hp: 41 };
    const first = again(start);
    expect(first).toMatchObject({ phase: 'room', hp: 41, roomRestarts: 1 });
    const second = again(first);
    expect(second).toMatchObject({ phase: 'room', hp: 20, roomRestarts: 2 });
    expect(again(second)).toMatchObject({ phase: 'end', won: false, hp: 0, roomRestarts: 3 });
    expect(again({ ...first, hp: 1 }).hp).toBe(1);
  });

  it('counts anew in the next room, but not in the run', () => {
    const { s, seed } = at('fork', { restarts: 4, roomRestarts: 2, daily: true });
    expect(does({ s, seed }, { t: 'door', i: 0 })).toMatchObject({ restarts: 4, roomRestarts: 0 });
  });
});

it('the prices and rewards are those of the contract', () => {
  expect(PRICES).toEqual({ card: 30, heal: 20, reroll: 10 });
  expect(Object.values(REWARDS).map(({ sparks }) => sparks)).toEqual([10, 20, 30]);
});
