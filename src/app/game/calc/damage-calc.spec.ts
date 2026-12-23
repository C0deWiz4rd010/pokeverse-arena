import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { POKEMON_TYPES } from '../../core/utils/type-chart';
import { ABILITIES } from '../engine/abilities';
import { Battle } from '../engine/battle';
import type { Battler, BattleMove } from '../engine/battle-types';
import { moveDamageRange } from '../engine/damage';
import { HELD_ITEMS } from '../engine/items';
import type { Terrain } from '../engine/terrain';
import type { Weather } from '../engine/weather';
import {
  DEFAULT_SETUP,
  buildPair,
  calculate,
  hitCounts,
  koVerdict,
  type CalcInput,
  type SideSetup,
} from './damage-calc';

const splash: BattleMove = {
  name: 'splash',
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  target: 'self',
};

function move(extra: Partial<BattleMove> = {}): BattleMove {
  return {
    name: 'hit',
    type: 'normal',
    power: 80,
    accuracy: 0,
    damageClass: 'physical',
    ...extra,
  };
}

function battler(extra: Partial<Battler> = {}): Battler {
  return {
    id: 1,
    name: 'x',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 200,
      attack: 120,
      defense: 100,
      'special-attack': 120,
      'special-defense': 100,
      speed: 100,
    },
    moves: [splash],
    ...extra,
  };
}

function input(extra: Partial<CalcInput> = {}): CalcInput {
  const used = extra.move ?? move();
  return {
    attacker: battler({ moves: [used] }),
    defender: battler(),
    move: used,
    a: DEFAULT_SETUP,
    d: DEFAULT_SETUP,
    weather: 'auto',
    terrain: 'auto',
    screens: [],
    crit: false,
    ...extra,
  };
}

/** A real battle of the same setup; `skipEntry` leaves field and stages to the test. */
function battle(i: CalcInput, seed: number, skipEntry = false): Battle {
  const b = new Battle(i.attacker, i.defender, seed);
  const [a, d] = b.state.sides;
  if (skipEntry) {
    (b as unknown as { started: boolean }).started = true;
    const f = b.state.field;
    if (i.weather !== 'auto') Object.assign(f, { weather: i.weather, weatherTurns: 9 });
    if (i.terrain !== 'auto') Object.assign(f, { terrain: i.terrain, terrainTurns: 9 });
    for (const s of i.screens) f.screens[1][s] = 5;
  }
  for (const [side, setup] of [
    [a, i.a],
    [d, i.d],
  ] as const) {
    for (const [stat, value] of Object.entries(setup.stages)) {
      side.stages[stat as keyof typeof side.stages] = value;
    }
    side.currentHp = Math.max(1, Math.floor((side.maxHp * setup.hpPercent) / 100));
    if (setup.tera) side.terastallized = side.battler.teraType;
  }
  a.status = i.a.status;
  return b;
}

/** The damage events of the move itself: they stand after the move line, before any residual. */
function hitsOf(b: Battle) {
  const events = b.takeTurn(0, 0);
  const at = events.findIndex((e) => e.kind === 'move' && e.side === 0);
  if (at < 0) return null;
  // A foe with an Assault Vest may not splash and struggles instead. When it goes first, the HP
  // on both sides are no longer those of the setup.
  if (events.slice(0, at).some((e) => e.kind === 'damage')) return null;
  const after = events.slice(at + 1);
  return { after, hit: after.find((e) => e.kind === 'damage' && e.side === 1) };
}

const r = new SeededRng('c2-calc');
const stat = () => r.int(40, 320);

function randomBattler(moves: BattleMove[], abilities: readonly Battler['ability'][]): Battler {
  const t1 = r.pick(POKEMON_TYPES);
  const t2 = r.pick(POKEMON_TYPES);
  return battler({
    level: r.int(5, 100),
    types: t1 === t2 || r.chance(0.4) ? [t1] : [t1, t2],
    stats: {
      hp: r.int(60, 420),
      attack: stat(),
      defense: stat(),
      'special-attack': stat(),
      'special-defense': stat(),
      speed: stat(),
    },
    moves,
    ability: r.chance(0.7) ? r.pick(abilities) : undefined,
    item: r.chance(0.6) ? r.pick(HELD_ITEMS).id : undefined,
    canEvolve: r.chance(0.3),
    weight: r.int(1, 500),
    teraType: r.pick(POKEMON_TYPES),
  });
}

function randomMove(): BattleMove {
  const special = r.chance(0.5);
  return move({
    type: r.pick(POKEMON_TYPES),
    power: r.int(20, 140),
    damageClass: special ? 'special' : 'physical',
    flags: r.chance(0.5) ? { contact: true } : undefined,
    priority: r.chance(0.1) ? 1 : 0,
    critStage: r.chance(0.1) ? 1 : undefined,
    multiHit: r.chance(0.08) ? [2, 5] : undefined,
    knockOff: r.chance(0.05) || undefined,
    powerFn: r.chance(0.1)
      ? r.pick([
          'target-weight',
          'weight-ratio',
          'gyro-ball',
          'electro-ball',
          'low-hp',
          'high-hp',
        ] as const)
      : undefined,
  });
}

const ENTRY = ABILITIES.filter(
  (a) => a.weatherOnEntry || a.terrainOnEntry || a.intimidate || a.download,
).map((a) => a.id);
const QUIET = ABILITIES.map((a) => a.id).filter((id) => !ENTRY.includes(id));

/**
 * Compares one real turn with the calculator: a description of any disagreement, `'no-move'` when
 * the attacker did not get to move.
 */
function disagreement(i: CalcInput, seed: number, skipEntry: boolean): string | null {
  const real = hitsOf(battle(i, seed, skipEntry));
  if (!real) return 'no-move';
  const { after, hit } = real;
  const normal = calculate(i);
  if (normal.block) {
    const dealt = after[0]?.kind === 'damage' && after[0].side === 1 ? after[0].amount : 0;
    return dealt === 0 ? null : `blocked (${normal.block}) but dealt ${dealt}`;
  }
  if (hit?.kind !== 'damage') return 'no hit';
  const rolls = hit.crit ? calculate({ ...i, crit: true }).rolls : normal.rolls;
  return rolls.includes(hit.amount) ? null : `${hit.amount} not in ${rolls.join()}`;
}

describe('damage calculator against the battle engine', () => {
  // In parts, so that a busy machine stays below the time limit of a single test.
  it.each([1, 2, 3, 4])(
    'has the real damage among its 16 values for random setups, part %i',
    () => {
      const fails: string[] = [];
      let cases = 0;
      while (cases < 75) {
        const used = randomMove();
        const side = (): SideSetup => ({
          hpPercent: r.chance(0.4) ? r.int(1, 99) : 100,
          stages: r.chance(0.4)
            ? {
                attack: r.int(-6, 6),
                defense: r.int(-6, 6),
                'special-attack': r.int(-6, 6),
                speed: r.int(-6, 6),
              }
            : {},
          status: r.chance(0.2) ? r.pick(['burn', 'paralysis', 'poison'] as const) : 'none',
          tera: r.chance(0.2),
        });
        const i = input({
          attacker: randomBattler([used], QUIET),
          defender: randomBattler([splash], QUIET),
          move: used,
          a: side(),
          d: { ...side(), status: 'none' },
          weather: r.pick(['none', 'sun', 'rain', 'sand', 'snow'] satisfies Weather[]),
          terrain: r.pick(['none', 'electric', 'grassy', 'psychic', 'misty'] satisfies Terrain[]),
          screens: r.chance(0.2)
            ? [r.pick(['reflect', 'light-screen', 'aurora-veil'] as const)]
            : [],
        });
        const result = disagreement(i, r.int(0, 1e9), true);
        if (result === 'no-move') continue;
        cases++;
        if (result) fails.push(`case ${cases}: ${result} ${JSON.stringify(i)}`);
      }
      expect(fails.slice(0, 3)).toEqual([]);
    },
  );

  it.each([1, 2, 3])('agrees when entry abilities set the field and the stages, part %i', () => {
    const fails: string[] = [];
    let cases = 0;
    while (cases < 67) {
      const used = randomMove();
      const i = input({
        attacker: randomBattler([used], ENTRY),
        defender: randomBattler([splash], ENTRY),
        move: used,
      });
      // equal Speed is a coin flip in battle
      if (i.attacker.stats.speed === i.defender.stats.speed || buildPair(i).speedTie) continue;
      const result = disagreement(i, r.int(0, 1e9), false);
      if (result === 'no-move') continue;
      cases++;
      if (result) fails.push(`case ${cases}: ${result} ${JSON.stringify(i)}`);
    }
    expect(fails.slice(0, 3)).toEqual([]);
  });

  it('gives exactly the set of values that many seeds produce', () => {
    for (let n = 0; n < 10; n++) {
      const used = move({ type: r.pick(POKEMON_TYPES), power: r.int(40, 140) });
      const i = input({
        attacker: randomBattler([used], QUIET),
        defender: { ...randomBattler([splash], []), types: ['water'], item: undefined },
        move: used,
        weather: 'none',
        terrain: 'none',
      });
      const got = new Set<number>();
      for (let seed = 0; seed < 600; seed++) {
        const real = hitsOf(battle(i, seed, true));
        if (real?.hit?.kind === 'damage' && !real.hit.crit) got.add(real.hit.amount);
      }
      const want = new Set(calculate(i).rolls);
      if (got.size) expect([...got].sort()).toEqual([...want].sort());
    }
  });

  it('equals moveDamageRange for a plain move', () => {
    const i = input();
    const { pair, field } = buildPair(i);
    expect(calculate(i).rolls).toEqual(
      moveDamageRange({
        attacker: pair.a,
        defender: pair.d,
        field,
        move: i.move,
        crit: false,
        defenderScreens: field.screens[1],
      }),
    );
  });

  it('matches repeated real turns in the KO table', () => {
    const setups = [
      input({ move: move({ power: 90 }), defender: battler({ item: 'sitrus-berry' }) }),
      input({ move: move({ power: 120 }), defender: battler({ ability: 'multiscale' }) }),
      input({
        move: move({ power: 30, multiHit: [2, 5] }),
        defender: battler({ item: 'focus-sash' }),
      }),
      input({
        move: move({ power: 90, recoil: 0.33 }),
        attacker: battler({ item: 'life-orb', moves: [move({ power: 90, recoil: 0.33 })] }),
      }),
    ];
    for (const i of setups) {
      const calc = calculate(i).ko;
      const counts = [0, 0, 0, 0];
      let runs = 0;
      for (let seed = 0; runs < 3000; seed++) {
        const b = battle({ ...i, attacker: { ...i.attacker, moves: [i.move] } }, seed, true);
        let crit = false;
        let fell = -1;
        for (let use = 0; use < 4 && !b.state.finished; use++) {
          crit ||= b.takeTurn(0, 0).some((e) => e.kind === 'damage' && e.crit);
          if (b.state.sides[1].currentHp <= 0) fell = use;
        }
        if (crit) continue;
        runs++;
        if (fell >= 0) for (let u = fell; u < 4; u++) counts[u]!++;
      }
      calc.forEach((p, u) => expect(Math.abs(p - counts[u]! / runs)).toBeLessThan(0.03));
    }
  }, 30000);
});

describe('damage calculator special cases', () => {
  const huge = move({ power: 250 });
  const strong = battler({
    moves: [huge],
    stats: { ...battler().stats, attack: 900 },
  });
  const frail = (extra: Partial<Battler>) =>
    calculate(input({ move: huge, attacker: strong, defender: battler(extra) }));

  it('lets Sturdy and a Focus Sash keep 1 HP from full', () => {
    for (const extra of [{ ability: 'sturdy' }, { item: 'focus-sash' }] as const) {
      const result = frail(extra);
      expect(new Set(result.rolls)).toEqual(new Set([199]));
      expect(result.ko.slice(0, 2)).toEqual([0, 1]);
    }
  });

  it('lets Multiscale weaken only the first strike of a multi-hit move', () => {
    const used = move({ power: 40, multiHit: [2, 2] });
    const plain = calculate(input({ move: used }));
    const scaled = calculate(input({ move: used, defender: battler({ ability: 'multiscale' }) }));
    expect(scaled.use.max).toBeLessThan(plain.use.max);
    expect(scaled.use.max).toBeGreaterThan(plain.use.max / 2);
    expect(scaled.strikes).toEqual([2, 2]);
  });

  it('does not lift the strikes of a multi-hit Tera move to 60 power', () => {
    const used = move({ power: 25, multiHit: [2, 5] });
    const attacker = battler({ teraType: 'normal', moves: [used] });
    const i = input({ attacker, move: used, a: { ...DEFAULT_SETUP, tera: true } });
    const { rolls } = calculate(i);
    const plain = move({ power: 25 });
    expect(rolls[0]).toBeLessThan(calculate({ ...i, move: plain }).rolls[0]!);
    for (let seed = 0; seed < 200; seed++) {
      const real = hitsOf(battle(i, seed, true));
      if (real?.hit?.kind === 'damage' && !real.hit.crit) expect(rolls).toContain(real.hit.amount);
    }
  });

  it('holds every real use of a multi-hit move in its range, also when it knocks out', () => {
    // the highest roll ends it with one strike, lower ones need a second and add up to more
    for (const [power, hits] of [
      [80, [2, 2]],
      [50, [2, 5]],
    ] as const) {
      const used = move({ power, multiHit: hits });
      const once = calculate(input({ move: move({ power }) })).use;
      const hp = once.max;
      const i = input({
        move: used,
        defender: battler({ stats: { ...battler().stats, hp } }),
      });
      const { use } = calculate(i);
      expect(use.min).toBeLessThanOrEqual(use.max);
      expect(use.max).toBeGreaterThan(once.max);
      for (let seed = 0; seed < 500; seed++) {
        const hit = hitsOf(battle(i, seed, true))!.after.filter(
          (e) => e.kind === 'damage' && e.side === 1,
        );
        if (hit.some((e) => e.kind === 'damage' && e.crit)) continue;
        const sum = hit.reduce((n, e) => n + (e.kind === 'damage' ? e.amount : 0), 0);
        expect(sum).toBeGreaterThanOrEqual(use.min);
        expect(sum).toBeLessThanOrEqual(use.max);
      }
    }
  });

  it('counts paralysis and Choice Scarf for Gyro Ball', () => {
    const gyro = move({ type: 'steel', power: 60, powerFn: 'gyro-ball' });
    const stats = {
      hp: 150,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    };
    const result = calculate(
      input({
        move: gyro,
        attacker: battler({ stats, moves: [gyro] }),
        defender: battler({ stats, item: 'choice-scarf' }),
        a: { ...DEFAULT_SETUP, status: 'paralysis' },
      }),
    );
    // Speed 50 against 150: power 76, so 33 + 2 = 35 at the highest roll and 29 at the lowest.
    expect(result.use).toEqual({ min: 29, max: 35, minPercent: 19, maxPercent: 23 });
  });

  it('counts fixed and fraction damage', () => {
    const toss = calculate(
      input({
        move: move({ power: 1, fixedDamage: 'level' }),
        defender: battler({ types: ['water'] }),
      }),
    );
    expect(new Set(toss.rolls)).toEqual(new Set([50]));
    expect(koVerdict(toss.ko)).toEqual({ kind: 'guaranteed', uses: 4, percent: 100 });
    const fang = calculate(input({ move: move({ power: 1, fractionDamage: 0.5 }) }));
    expect(fang.use.min).toBe(100);
    expect(koVerdict(fang.ko).kind).toBe('survives');
  });

  it('knocks out with a one-hit KO move and fails against a higher level', () => {
    const used = move({ power: 1, accuracy: 30, ohko: true });
    const result = calculate(input({ move: used }));
    expect(result.use.min).toBe(200);
    expect(result.accuracy).toBe(30);
    expect(result.ko[0]).toBe(1);
    expect(calculate(input({ move: used, defender: battler({ level: 60 }) })).block).toBe('ohko');
  });

  it('names what stops a move', () => {
    const water = move({ type: 'water' });
    expect(
      calculate(input({ move: water, defender: battler({ ability: 'water-absorb' }) })).block,
    ).toBe('ability');
    const ground = move({ type: 'ground' });
    expect(
      calculate(input({ move: ground, defender: battler({ item: 'air-balloon' }) })).block,
    ).toBe('balloon');
    expect(calculate(input({ move: move({ priority: 1 }), terrain: 'psychic' })).block).toBe(
      'terrain',
    );
    expect(calculate(input({ defender: battler({ types: ['ghost'] }) })).block).toBe('immune');
    const status = calculate(input({ move: splash }));
    expect(status.block).toBe('status-move');
    expect(status.rolls).toEqual([]);
    expect(status.ko).toEqual([]);
  });

  it('applies a certain stat drop between uses', () => {
    const special = move({ power: 40, damageClass: 'special' });
    const spray = move({
      ...special,
      secondary: { chance: 100, boosts: { 'special-defense': -2 }, boostTarget: 'opponent' },
    });
    const dropped = calculate(input({ move: spray })).ko;
    const plain = calculate(input({ move: special })).ko;
    expect(dropped[3]).toBeGreaterThan(plain[3]!);
  });

  it('lets the user of a self-KO move act only once', () => {
    expect(calculate(input({ move: move({ power: 20, selfKo: true }) })).ko).toEqual([0]);
  });

  it('stops counting uses when recoil has taken the user out', () => {
    const used = move({ power: 40, recoil: 1 });
    const result = calculate(input({ move: used, a: { ...DEFAULT_SETUP, hpPercent: 1 } }));
    expect(result.ko).toEqual([0, 0, 0, 0]);
  });

  it('heals the user with a draining move without changing what it deals', () => {
    const plain = calculate(input({ move: move({ power: 60 }) }));
    const drain = calculate(input({ move: move({ power: 60, drain: 0.5 }) }));
    expect(drain.rolls).toEqual(plain.rolls);
    expect(drain.ko).toEqual(plain.ko);
  });

  it('shows what entry abilities did and marks a tie between two setters', () => {
    const result = calculate(
      input({
        attacker: battler({ ability: 'drought', moves: [move()] }),
        defender: battler({ ability: 'drizzle' }),
      }),
    );
    expect(result.weather).toBe('sun');
    expect(result.speedTie).toBe(true);
    const cut = calculate(input({ defender: battler({ ability: 'intimidate' }) }));
    expect(cut.entryStages.attacker).toEqual({ attack: -1 });
  });

  it('knows how often a multi-hit move strikes', () => {
    expect(hitCounts(move({ multiHit: [2, 5] })).reduce((sum, [, p]) => sum + p, 0)).toBeCloseTo(1);
    expect(hitCounts(move())).toEqual([[1, 1]]);
  });
});

describe('koVerdict', () => {
  it('never rounds an uncertain chance to 0 or 100', () => {
    expect(koVerdict([0.0001, 1])).toEqual({ kind: 'chance', uses: 1, percent: 1, sureAt: 2 });
    expect(koVerdict([0, 0.9999])).toEqual({ kind: 'chance', uses: 2, percent: 99 });
    expect(koVerdict([0, 0, 0, 0])).toEqual({ kind: 'survives', uses: 4, percent: 0 });
  });
});
