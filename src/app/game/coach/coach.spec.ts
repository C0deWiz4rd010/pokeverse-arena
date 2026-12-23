import { describe, expect, it } from 'vitest';
import { makeBattler, makeMove, flatStats } from '../../../testing/battle';
import { SeededRng } from '../../core/utils/rng';
import {
  TeamBattle,
  type BattleMove,
  type Battler,
  type BossScriptId,
  type OmenId,
  type TeamAction,
} from '../engine';
import { analyse } from './analyse';
import { applyBelief } from './belief';
import { reasonFor } from './explain';
import { BattleJournal, createBattle, replay, type DecisionPoint } from './record';
import { legalChoices } from './rollout';
import type {
  BattleRecord,
  BattleSetupRecord,
  CoachChoice,
  CoachReason,
  CoachResult,
} from './types';

const OMENS: readonly OmenId[] = [
  'mirror-sky',
  'backwards-clock',
  'open-crystals',
  'weak-spots',
  'no-repeat',
  'minefield',
  'no-healing',
];
const BOSSES: readonly BossScriptId[] = ['fury', 'snare', 'storm', 'bastion', 'renew'];

function mon(id: number): Battler {
  const types = (['fire', 'water', 'grass', 'normal', 'dark', 'ice'] as const)[id % 6]!;
  return makeBattler({
    id,
    name: `mon-${id}`,
    types: [types],
    teraType: 'steel',
    stats: flatStats(160, 70 + (id % 5) * 6),
    moves: [
      makeMove({ name: 'own', type: types, power: 80 }),
      makeMove({ name: 'tackle', power: 50 }),
      makeMove({ name: 'u-turn', type: 'bug', power: 60, pivot: true }),
      makeMove({
        name: 'recover',
        power: 0,
        damageClass: 'status',
        target: 'self',
        healing: 0.5,
        pp: 4,
      }),
    ],
  });
}

const teams: BattleSetupRecord['teams'] = [
  [mon(1), mon(2), mon(3)],
  [mon(4), mon(5), mon(6)],
];

/** A match between a player who picks at random and the CPU, noted as the screen would. */
function play(setup: BattleSetupRecord): { record: BattleRecord; end: TeamBattle } {
  const tb = createBattle(setup);
  const journal = new BattleJournal(setup);
  const rng = new SeededRng(`${setup.seed}|test`);
  for (let i = 0; i < 120 && !tb.state.finished; i++) {
    if (tb.mustSwitch(1)) {
      journal.events(tb.autoForceSwitch(1));
      journal.send(1, tb.state.active[1]);
      continue;
    }
    const forced = tb.mustSwitch(0);
    const pick = rng.pick(legalChoices(tb, forced, setup));
    if (pick.kind === 'send') {
      journal.events(tb.forceSwitch(0, pick.to));
      journal.send(0, pick.to);
      continue;
    }
    const a: TeamAction =
      pick.kind === 'switch'
        ? { type: 'switch', to: pick.to }
        : { type: 'move', index: pick.index, tera: pick.tera, pivotTo: pick.pivotTo };
    const b = tb.chooseAction(1);
    journal.turn(a, b);
    journal.events(tb.takeTurn(a, b));
  }
  return { record: journal.finish(), end: tb };
}

function solve(record: BattleRecord): CoachResult {
  const search = analyse(record);
  for (;;) {
    const step = search.next();
    if (step.done) return step.value;
  }
}

/** A duel noted turn by turn with the given move indices of the player. */
function duel(mine: Battler, foe: Battler, picks: number[], seed = 'duel'): BattleRecord {
  const setup: BattleSetupRecord = { seed, teams: [[mine], [foe]], aiTier: 'strong' };
  const tb = createBattle(setup);
  const journal = new BattleJournal(setup);
  for (const index of picks) {
    if (tb.state.finished) break;
    const a: TeamAction = { type: 'move', index };
    const b = tb.chooseAction(1);
    journal.turn(a, b);
    journal.events(tb.takeTurn(a, b));
  }
  return journal.finish();
}

describe('coach replay', () => {
  const cases: [string, Partial<BattleSetupRecord>][] = [
    ['plain', {}],
    ['locked', { teraLocked: true, noSwitch: true }],
    ...BOSSES.map((boss): [string, Partial<BattleSetupRecord>] => [`boss ${boss}`, { boss }]),
    ...OMENS.map((omen): [string, Partial<BattleSetupRecord>] => [
      `omen ${omen}`,
      { rules: { omens: [omen], inverse: omen === 'mirror-sky' } },
    ]),
  ];

  it.each(cases)('plays %s matches again exactly', (name, over) => {
    for (let n = 0; n < 6; n++) {
      const { record, end } = play({ seed: `${name}-${n}`, teams, aiTier: 'strong', ...over });
      const again = replay(record);
      expect(again?.end.state).toEqual(end.state);
      // A fork taken on the way goes on like the original did.
      const point = again!.points.at(-1)!;
      expect(point.state.fork().state).toEqual(point.state.state);
    }
  });

  it('notices a record that does not fit', () => {
    const { record } = play({ seed: 'tampered', teams, aiTier: 'strong' });
    expect(replay({ ...record, check: 'nope' })).toBeNull();
    expect(solve({ ...record, check: 'nope' })).toEqual({ kind: 'unavailable' });
  });
});

describe('coach belief', () => {
  it('forgets what the player never saw and keeps what was shown', () => {
    const tb = new TeamBattle(teams[0], teams[1], 'b');
    tb.active(1).revealed = [1];
    applyBelief(tb, { items: new Set(), onField: new Set([0]) }, new SeededRng('x'));
    const [active, bench] = tb.state.parties[1];
    expect(active!.battler.moves[1]!.name).toBe('tackle');
    expect(active!.battler.moves.map((m) => m.name)).toEqual([
      'assumed',
      'tackle',
      'assumed',
      'assumed',
    ]);
    expect(bench!.battler.teraType).toBeUndefined();
    expect(bench!.battler.ability).toBeUndefined();
    // The shared battlers are untouched.
    expect(teams[1][0]!.moves[0]!.name).toBe('own');
  });

  it('keeps an announced strike', () => {
    const tb = new TeamBattle([mon(1)], [mon(4)], 'b', { boss: 'fury' });
    tb.state.boss!.strike = { moveIndex: 2, turn: 3 };
    applyBelief(tb, { items: new Set(), onField: new Set([0]) }, new SeededRng('x'));
    expect(tb.active(1).battler.moves[2]!.name).toBe('u-turn');
  });
});

/** Slower than the foe but with a move that ends the fight whenever it is used. */
const finisher = makeBattler({
  name: 'hero',
  stats: flatStats(100, 60),
  moves: [makeMove({ name: 'tickle', power: 5 }), makeMove({ name: 'finisher', power: 250 })],
});
const bully = makeBattler({
  name: 'bully',
  stats: { ...flatStats(100, 60), speed: 90 },
  moves: [makeMove({ name: 'slam', power: 90 })],
});

describe('coach analysis', () => {
  it('names a knockout the player walked past, the same way every time', () => {
    const record = duel(finisher, bully, [0, 0, 0, 0, 0, 0]);
    const result = solve(record);
    expect(result).toMatchObject({
      kind: 'advice',
      better: { kind: 'move', move: 'finisher' },
      reason: { kind: 'ko-sure', accuracy: 100 },
    });
    expect(solve(record)).toEqual(result);
  });

  it('calls a hopeless fight a bad matchup', () => {
    const weak = makeBattler({
      name: 'weak',
      stats: flatStats(40, 20),
      moves: [makeMove({ name: 'poke', power: 10 }), makeMove({ name: 'prod', power: 15 })],
    });
    const giant = makeBattler({ name: 'giant', stats: flatStats(400, 150) });
    expect(solve(duel(weak, giant, [0, 0, 0]))).toMatchObject({ kind: 'matchup', wins: 0 });
  });

  it('gives no tip between two equal moves', () => {
    const even = (name: string): Battler =>
      makeBattler({ name, moves: [makeMove({ name: 'a' }), makeMove({ name: 'b' })] });
    let n = 0;
    let record: BattleRecord;
    do record = duel(even('me'), even('you'), Array(40).fill(0), `coin-${n++}`);
    while (replay(record)!.end.state.winner !== 1);
    expect(solve(record).kind).not.toBe('advice');
  });

  it('does not depend on anything the player never saw', () => {
    const hidden = (power: number, type: 'ghost' | 'rock'): Battler => ({
      ...bully,
      teraType: type,
      moves: [...bully.moves, makeMove({ name: 'unused', type, power })],
    });
    const a = solve(duel(finisher, hidden(2, 'ghost'), [0, 0, 0, 0, 0, 0]));
    const b = solve(duel(finisher, hidden(3, 'rock'), [0, 0, 0, 0, 0, 0]));
    expect(a).toEqual(b);
  });

  it('claims no knockout through a boss barrier', () => {
    const tb = new TeamBattle([finisher], [bully], 'barrier', { boss: 'fury' });
    const point: DecisionPoint = {
      state: tb,
      forced: false,
      actual: { kind: 'move', index: 0, tera: false, move: 'tickle' },
      foeAction: { type: 'move', index: 0 },
      turn: 1,
      knowledge: { items: new Set(), onField: new Set([0]) },
      events: [],
    };
    const better: CoachChoice = { kind: 'move', index: 1, tera: false, move: 'finisher' };
    const setup: BattleSetupRecord = {
      seed: 'barrier',
      teams: [[finisher], [bully]],
      aiTier: 'strong',
    };
    expect(reasonFor(tb.fork('e'), point, better, setup).kind).toBe('more-damage');
  });

  /** The reason given for `better` instead of the first move, on turn 1. */
  function reason(mine: Battler[], foe: Battler, better: CoachChoice): CoachReason {
    const tb = new TeamBattle(mine, [foe], 'reason');
    const point: DecisionPoint = {
      state: tb,
      forced: false,
      actual: { kind: 'move', index: 0, tera: false, move: 'tickle' },
      foeAction: { type: 'move', index: 0 },
      turn: 1,
      knowledge: { items: new Set(), onField: new Set([0]) },
      events: [],
    };
    const setup: BattleSetupRecord = { seed: 'reason', teams: [mine, [foe]], aiTier: 'strong' };
    return reasonFor(tb.fork('e'), point, better, setup);
  }

  const second: CoachChoice = { kind: 'move', index: 1, tera: false, move: 'finisher' };

  it('counts the entry abilities of the first turn', () => {
    const hero = makeBattler({
      name: 'hero',
      stats: flatStats(200, 100),
      moves: [makeMove({ name: 'tickle', power: 5 }), makeMove({ name: 'break', power: 100 })],
    });
    const wall = (ability?: 'intimidate'): Battler =>
      makeBattler({ name: 'wall', stats: flatStats(400, 100), ability, moves: bully.moves });
    const plain = reason([hero], wall(), second);
    const cowed = reason([hero], wall('intimidate'), second);
    expect(plain.kind).toBe('more-damage');
    expect(cowed.kind).toBe('more-damage');
    if (plain.kind === 'more-damage' && cowed.kind === 'more-damage') {
      expect(cowed.alt).toBeLessThan(plain.alt * 0.75);
    }
  });

  it('claims no damage into an absorbing ability', () => {
    const hero = makeBattler({
      name: 'hero',
      moves: [
        makeMove({ name: 'tickle', power: 5 }),
        makeMove({ name: 'surf', type: 'water', power: 250 }),
      ],
    });
    expect(reason([hero], bully, second).kind).not.toBe('replays-only');
    expect(reason([hero], { ...bully, ability: 'water-absorb' }, second).kind).toBe('replays-only');
  });

  it('claims no weakness the foe is immune to', () => {
    const lead = makeBattler({ name: 'lead', moves: finisher.moves });
    const digger = makeBattler({
      name: 'digger',
      moves: [makeMove({ name: 'quake', type: 'ground', power: 100 })],
    });
    const floater = makeBattler({ name: 'floater', types: ['electric'], moves: bully.moves });
    const to: CoachChoice = { kind: 'switch', to: 1, name: 'digger' };
    expect(reason([lead, digger], floater, to).kind).toBe('hits-weakness');
    const levitating: Battler = { ...floater, ability: 'levitate' };
    expect(reason([lead, digger], levitating, to).kind).toBe('replays-only');
  });

  it.each<[string, Partial<BattleMove>]>([
    ['may burn first', { secondary: { chance: 0.001, status: 'burn' } }],
    ['may knock out first with a critical hit', { power: 98 }],
  ])('calls no knockout sure when the foe %s', (_, over) => {
    const foe = { ...bully, moves: [{ ...bully.moves[0]!, ...over }] };
    expect(reason([finisher], foe, second).kind).not.toBe('ko-sure');
  });

  describe('a knockout claim', () => {
    const claim = (
      prepare: (tb: TeamBattle) => void,
      foeAction: TeamAction = { type: 'move', index: 0 },
      mine = finisher,
    ): string => {
      const tb = new TeamBattle([mine], [{ ...bully, teraType: 'ghost' }], 'claim');
      prepare(tb);
      const point: DecisionPoint = {
        state: tb,
        forced: false,
        actual: { kind: 'move', index: 0, tera: false, move: 'tickle' },
        foeAction,
        turn: 1,
        knowledge: { items: new Set(), onField: new Set([0]) },
        events: [],
      };
      const better: CoachChoice = { kind: 'move', index: 1, tera: false, move: 'finisher' };
      const setup: BattleSetupRecord = {
        seed: 'claim',
        teams: [[mine], [bully]],
        aiTier: 'strong',
      };
      return reasonFor(tb.fork('e'), point, better, setup).kind;
    };

    it('stands when nothing can get in the way', () => {
      expect(claim(() => undefined)).toBe('ko-sure');
    });

    it('is not made when the foe Terastallizes out of reach that turn', () => {
      expect(claim(() => undefined, { type: 'move', index: 0, tera: true })).not.toContain('ko-');
    });

    it('is not made for a paralysed Pokémon', () => {
      expect(claim((tb) => (tb.active(0).status = 'paralysis'))).not.toContain('ko-');
    });

    it('is not made for a move that only charges this turn', () => {
      const [tickle, big] = finisher.moves;
      const charger = { ...finisher, moves: [tickle!, { ...big!, charge: {} }] };
      expect(claim(() => undefined, undefined, charger)).not.toContain('ko-');
    });
  });
});

describe('coach numbers', () => {
  const ball = makeMove({
    name: 'ball',
    power: 60,
    damageClass: 'special',
    powerFn: 'electro-ball',
  });
  const mine = (moves: BattleMove[], over: Partial<Battler> = {}): Battler =>
    makeBattler({ name: 'mine', stats: flatStats(100, 100), moves, ...over });
  const setupOf = (own: Battler[], foe: Battler): BattleSetupRecord => ({
    seed: 'numbers',
    teams: [own, [foe]],
    aiTier: 'strong',
  });
  const pointAt = (state: TeamBattle, actual: CoachChoice): DecisionPoint => ({
    state,
    forced: false,
    actual,
    foeAction: { type: 'move', index: 0 },
    turn: 1,
    knowledge: { items: new Set(), onField: new Set([0]) },
    events: [],
  });
  const tickle: CoachChoice = { kind: 'move', index: 0, tera: false, move: 'tickle' };

  // Stats of 100 at level 50. Electro Ball has power 60 at equal Speed and 80 with Tailwind; the
  // 16 rolls of power 80 with STAB add up to 806, those of a resisted hit to 400.
  it("count the player's Tailwind for Electro Ball", () => {
    const own = [mine([makeMove({ name: 'tickle', power: 5 }), ball])];
    const foe = makeBattler({ name: 'wall', stats: flatStats(400, 100) });
    const tb = new TeamBattle(own, [foe], 'numbers');
    tb.state.field.tailwind[0] = 3;
    const better: CoachChoice = { kind: 'move', index: 1, tera: false, move: 'ball' };
    expect(reasonFor(tb.fork('e'), pointAt(tb, tickle), better, setupOf(own, foe))).toMatchObject({
      kind: 'more-damage',
      alt: 50, // 806 / 16
    });
  });

  it("count the foe's Tailwind for its Electro Ball", () => {
    const own = [mine([makeMove()]), mine([makeMove()], { name: 'steel', types: ['steel'] })];
    const foe = makeBattler({ name: 'foe', stats: flatStats(400, 100), moves: [ball] });
    const tb = new TeamBattle(own, [foe], 'numbers');
    tb.active(1).revealed = [0];
    tb.state.field.tailwind[1] = 3;
    const to: CoachChoice = { kind: 'switch', to: 1, name: 'steel' };
    expect(reasonFor(tb.fork('e'), pointAt(tb, tickle), to, setupOf(own, foe))).toEqual({
      kind: 'takes-less',
      altPct: 25,
      actualPct: 50,
      assumed: false,
    });
  });

  describe('for the move to Terastallize with', () => {
    /** The index of the one Tera choice offered. */
    const teraPick = (moves: BattleMove[], prepare: (tb: TeamBattle) => void): number[] => {
      const own = [mine(moves, { types: ['water'], teraType: 'dragon' })];
      const foe = makeBattler({ name: 'foe', stats: flatStats(400, 100) });
      const tb = new TeamBattle(own, [foe], 'numbers');
      prepare(tb);
      return legalChoices(tb, false, setupOf(own, foe)).flatMap((c) =>
        c.kind === 'move' && c.tera ? [c.index] : [],
      );
    };
    const strike = makeMove({ name: 'strike', power: 70 });

    it("count the player's Tailwind", () => {
      expect(teraPick([strike, ball], () => undefined)).toEqual([0]);
      expect(teraPick([strike, ball], (tb) => (tb.state.field.tailwind[0] = 3))).toEqual([1]);
      expect(teraPick([strike, ball], (tb) => (tb.state.field.tailwind[1] = 3))).toEqual([0]);
    });

    it('count an active Flash Fire', () => {
      const ember = makeMove({ name: 'ember', type: 'fire', power: 60 });
      expect(teraPick([strike, ember], () => undefined)).toEqual([0]);
      expect(teraPick([strike, ember], (tb) => (tb.active(0).volatiles.flashFire = true))).toEqual([
        1,
      ]);
    });

    it("count the foe's screens", () => {
      const beam = makeMove({ name: 'beam', power: 60, damageClass: 'special' });
      expect(teraPick([strike, beam], () => undefined)).toEqual([0]);
      expect(teraPick([strike, beam], (tb) => (tb.state.field.screens[1].reflect = 5))).toEqual([
        1,
      ]);
      expect(teraPick([strike, beam], (tb) => (tb.state.field.screens[0].reflect = 5))).toEqual([
        0,
      ]);
    });
  });
});
