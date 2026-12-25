/** Whole runs with random actions, and the saves they leave behind, whole and damaged. */
import { SeededRng } from '../../core/utils/rng';
import { KITS } from './data/kits';
import { HELP_STEPS } from './help';
import { ITEM_CAP, ITEM_IDS } from './items';
import { LAST_ROOM } from './map';
import { fitToSeed, parseRun } from './parse-run';
import { riddleOf } from './riddle';
import { BUY_HEAL, maxHpOf, newRun, offersOf, reduceRun, roomOf } from './run';
import type { Assist, RiftAction, RiftState } from './types';

const LEVELS = [0, 1, 2, 3] as const;
/** More than any run needs; whoever gets there runs in circles. */
const STEPS_MOST = 2000;

const anyHelp = (rng: SeededRng): Assist => ({
  tempo: rng.pick(HELP_STEPS.tempo),
  warnPct: rng.pick(HELP_STEPS.warnPct),
  damagePct: rng.pick(HELP_STEPS.damagePct),
});

function anyStart(rng: SeededRng): RiftState {
  return newRun({
    species: rng.pick(KITS).species,
    risk: rng.pick([0, 1, 2, 3, 4, 5] as const),
    daily: rng.chance(0.3),
    assist: anyHelp(rng),
    perks: {
      hp: rng.pick(LEVELS),
      rerolls: rng.pick(LEVELS),
      sparks: rng.pick(LEVELS),
      items: rng.shuffle(ITEM_IDS).slice(0, rng.int(0, ITEM_IDS.length)),
    },
  });
}

const cleared = (rng: SeededRng): RiftAction => ({
  t: 'cleared',
  hp: rng.pick([1, 20, 60, 120, 400]),
  revived: rng.chance(0.1),
  ticks: rng.int(600, 4000),
  kills: rng.int(5, 60),
});

/** What a player could do now to get on. */
function onward(rng: SeededRng, { phase }: RiftState): RiftAction {
  switch (phase) {
    case 'room':
      return cleared(rng);
    case 'fork':
      return { t: 'door', i: rng.int(0, 1) };
    case 'offer':
      return rng.chance(0.3) ? { t: 'reroll' } : { t: 'pick', i: rng.int(0, 2) };
    case 'shop':
      return rng.pick<RiftAction>([
        { t: 'buy', i: rng.int(0, BUY_HEAL) },
        { t: 'buy', i: rng.int(0, BUY_HEAL) },
        { t: 'reroll' },
        { t: 'skip' },
      ]);
    case 'rest':
      return { t: 'rest', i: rng.int(0, 3) };
    case 'riddle':
    case 'end':
      return { t: 'answer', i: rng.int(0, 2) };
  }
}

const ODD = [-1, 0, 1, 2, 3, 7, 0.5, 1e12, NaN, Infinity, -Infinity];

/** Anything at all, but nothing that gives up. */
function nonsense(rng: SeededRng, s: RiftState): RiftAction {
  const i = rng.pick(ODD);
  return rng.pick<RiftAction>([
    { t: rng.pick(['door', 'pick', 'buy', 'rest', 'answer'] as const), i },
    { t: rng.pick(['reroll', 'skip'] as const) },
    { t: 'assist', assist: anyHelp(rng) },
    { t: 'assist', assist: { tempo: i, warnPct: i, damagePct: i } as unknown as Assist },
    { t: 'cleared', hp: i, revived: true, ticks: rng.pick(ODD), kills: rng.pick(ODD) },
    // The third time ends a Daily Run.
    s.daily ? { t: 'skip' } : { t: 'resume' },
    { t: 'cheat' } as unknown as RiftAction,
  ]);
}

const givingUp = (rng: SeededRng): RiftAction =>
  rng.pick<RiftAction>([
    { t: 'down', ticks: rng.pick(ODD), kills: rng.pick(ODD) },
    { t: 'quit' },
    { t: 'resume' },
  ]);

/** What is wrong with a state, whatever led to it. */
function faults(s: RiftState): string[] {
  const max = maxHpOf(s);
  const isOver = s.phase === 'end';
  const counts = [s.rev, s.hp, s.sparks, s.ticks, s.kills, s.shards, s.restarts, s.rerolled];
  const ids = s.build.boons.map(({ id }) => id);
  const rules: Record<string, boolean> = {
    'whole numbers': counts.every((n) => Number.isSafeInteger(n) && n >= 0),
    'path as long as the way': s.path.length === s.room + 1 && s.room <= LAST_ROOM,
    'HP up to the maximum': s.hp <= max && (s.hp >= 1 || (isOver && !s.won)),
    'each boon once': new Set(ids).size === ids.length,
    'four items, each once':
      s.build.items.length <= ITEM_CAP && new Set(s.build.items).size === s.build.items.length,
    'help used is remembered':
      s.eased.tempo <= s.assist.tempo &&
      s.eased.warnPct >= s.assist.warnPct &&
      s.eased.damagePct <= s.assist.damagePct,
    'won only at the end': !s.won || (isOver && s.room === LAST_ROOM),
    'fewer restarts here than in all': s.roomRestarts <= s.restarts,
  };
  return Object.keys(rules).filter((rule) => !rules[rule]);
}

interface Walk {
  readonly seed: string;
  readonly states: readonly RiftState[];
  readonly actions: readonly RiftAction[];
}

/** One run with checks after every step. With `stops` it may end early. */
function walk(name: string, stops: boolean): Walk {
  const rng = new SeededRng(`walk ${name}`);
  const seed = `seed ${name}`;
  let s = anyStart(rng);
  const states = [s];
  const actions: RiftAction[] = [];
  while (s.phase !== 'end' && states.length < STEPS_MOST) {
    const action =
      stops && rng.chance(0.03)
        ? givingUp(rng)
        : rng.chance(0.3)
          ? nonsense(rng, s)
          : onward(rng, s);
    const before = JSON.stringify(s);
    const next = reduceRun(s, action, seed);
    const where = `${name}: ${before} + ${JSON.stringify(action)}`;
    if (JSON.stringify(s) !== before) throw new Error(`changed the old state, ${where}`);
    if (next === s) continue;
    if (next.rev !== s.rev + 1) throw new Error(`rev ${next.rev}, ${where}`);
    if (next.sparks < s.sparks && next.phase === 'fork')
      throw new Error(`paid at a door, ${where}`);
    const wrong = faults(next);
    if (wrong.length > 0) throw new Error(`${wrong.join(', ')}; ${where}`);
    states.push((s = next));
    actions.push(action);
  }
  return { seed, states, actions };
}

const walks = (count: number, name: string, stops: boolean): Walk[] =>
  Array.from({ length: count }, (_, i) => walk(`${name} ${i}`, stops));

const WHOLE = walks(300, 'whole', false);
const BROKEN_OFF = walks(200, 'any', true);
const ALL = [...WHOLE, ...BROKEN_OFF];

describe('300 whole runs with random actions', () => {
  it('all end with the last boss', () => {
    for (const { seed, states } of WHOLE) {
      expect(states.at(-1), seed).toMatchObject({ phase: 'end', won: true, room: LAST_ROOM });
    }
  });

  it('visit every phase and every kind of special room', () => {
    const phases = new Set(WHOLE.flatMap(({ states }) => states.map(({ phase }) => phase)));
    expect(phases.size).toBe(7);
  });

  it('are the same again with the same actions', () => {
    for (const { seed, states, actions } of WHOLE.slice(0, 50)) {
      const last = actions.reduce((s, action) => reduceRun(s, action, seed), states[0]!);
      expect(last).toEqual(states.at(-1));
    }
  });

  it('200 more end early or late, but always', () => {
    for (const { seed, states } of BROKEN_OFF) expect(states.at(-1)!.phase, seed).toBe('end');
    const won = BROKEN_OFF.filter(({ states }) => states.at(-1)!.won).length;
    expect(won).toBeGreaterThan(0);
    expect(won).toBeLessThan(BROKEN_OFF.length);
  });
});

describe('a choice in one room', () => {
  /** Rooms and riddles that a run meets when `choices` decides. */
  function met(seed: string, choices: string): Map<string, string> {
    const rng = new SeededRng(choices);
    const found = new Map<string, string>();
    let s = newRun({
      species: 25,
      risk: 0,
      daily: false,
      assist: { tempo: 100, warnPct: 100, damagePct: 100 },
      perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    });
    while (s.phase !== 'end') {
      if (s.phase === 'room') {
        const { solid, ...room } = roomOf(s, seed);
        found.set(`${s.room} ${room.kind}`, JSON.stringify({ ...room, solid: [...solid] }));
      }
      if (s.phase === 'riddle') found.set(`${s.room}`, JSON.stringify(riddleOf(s, seed)));
      s = reduceRun(s, onward(rng, s), seed);
    }
    return found;
  }

  it('never changes who waits in a later one', () => {
    let compared = 0;
    for (let n = 0; n < 30; n++) {
      const one = met(`same ${n}`, 'one');
      for (const [where, what] of met(`same ${n}`, 'other')) {
        if (!one.has(where)) continue;
        compared++;
        expect(one.get(where), `same ${n}, ${where}`).toBe(what);
      }
    }
    expect(compared).toBeGreaterThan(200);
  });
});

describe('saves', () => {
  it('of every state come back unchanged, in under 2 kB', () => {
    let longest = 0;
    for (const { seed, states } of ALL) {
      for (const s of states) {
        const json = JSON.stringify(s);
        longest = Math.max(longest, json.length);
        const back = parseRun(JSON.parse(json));
        // The quick look first: `toEqual` for every state takes long.
        if (JSON.stringify(back) !== json) expect(back, json).toEqual(s);
        if (fitToSeed(s, seed) !== s) expect.fail(`does not fit its seed: ${json}`);
      }
    }
    expect(longest).toBeGreaterThan(500);
    expect(longest).toBeLessThan(2048);
  });

  const JUNK: readonly unknown[] = [
    null,
    undefined,
    -1,
    0,
    1,
    2,
    1.5,
    1e300,
    NaN,
    '',
    '1',
    'shop',
    'end',
    true,
    [],
    {},
    [null, 1, 'fire-first'],
    { id: 'fire-first', rank: 3 },
  ];

  /** Replaces, removes or cuts off something, at any depth. */
  function damage(rng: SeededRng, value: unknown): void {
    if (typeof value !== 'object' || value === null) return;
    const holder = value as Record<string, unknown>;
    const keys = Object.keys(holder);
    if (keys.length === 0) return;
    const key = rng.pick(keys);
    const inner = holder[key];
    if (typeof inner === 'object' && inner !== null && rng.chance(0.6)) damage(rng, inner);
    else if (Array.isArray(inner) && rng.chance(0.5)) inner.length = rng.int(0, inner.length);
    else if (rng.chance(0.2)) delete holder[key];
    else holder[key] = rng.pick(JUNK);
  }

  it('5,000 damaged ones never throw, and what comes back can be played', () => {
    const rng = new SeededRng('damage');
    let refused = 0;
    for (let n = 0; n < 5000; n++) {
      const { seed, states } = rng.pick(ALL);
      const raw = JSON.parse(JSON.stringify(rng.pick(states))) as unknown;
      for (let times = rng.int(1, 4); times > 0; times--) damage(rng, raw);
      const json = JSON.stringify(raw);
      const s = parseRun(raw);
      if (!s) {
        refused++;
        continue;
      }
      expect(faults(s), json).toEqual([]);
      // Repaired once, it needs no more repair.
      expect(parseRun(JSON.parse(JSON.stringify(s))), json).toEqual(s);
      const fit = fitToSeed(s, seed);
      if (fit) {
        expect(faults(fit), json).toEqual([]);
        expect(fitToSeed(parseRun(JSON.parse(JSON.stringify(fit)))!, seed), json).toEqual(fit);
      }
      if (s.phase === 'offer' || s.phase === 'shop') expect(offersOf(s, seed)).toHaveLength(3);
      if (s.phase === 'room') expect(roomOf(s, seed).room).toBe(s.room);
      let next = s;
      for (let step = 0; step < 6; step++) {
        next = reduceRun(next, rng.chance(0.5) ? onward(rng, next) : nonsense(rng, next), seed);
        expect(faults(next), json).toEqual([]);
      }
    }
    // Both happen often, so both are tested.
    expect(refused).toBeGreaterThan(500);
    expect(refused).toBeLessThan(4500);
  });
});
