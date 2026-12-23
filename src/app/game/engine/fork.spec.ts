import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import type { BossScriptId } from './boss';
import { makeMechMon } from './golden-fixtures';
import { OMEN_IDS, omenRules } from './omens';
import { TeamBattle, type TeamBattleOptions } from './team-battle';
import type { BattleEvent } from './battle-types';

const BOSSES: BossScriptId[] = ['fury', 'snare', 'storm', 'bastion', 'renew'];
const CASES: [string, TeamBattleOptions][] = [
  ['plain', {}],
  ['a gym field', { field: { weather: 'rain', terrain: 'grassy' } }],
  ['locks', { noSwitch: true, teraLocked: true }],
  ...BOSSES.map((boss): [string, TeamBattleOptions] => [`boss ${boss}`, { boss }]),
  ...OMEN_IDS.map((id): [string, TeamBattleOptions] => [`omen ${id}`, { rules: omenRules(id) }]),
];

function make(opts: TeamBattleOptions, seed: number): TeamBattle {
  const rng = new SeededRng(`fork-${seed}`);
  const team = () => [1, 2, 3].map((i) => makeMechMon(rng, i));
  return new TeamBattle(team(), team(), seed, opts);
}

function step(tb: TeamBattle): BattleEvent[] {
  const events: BattleEvent[] = [];
  for (const side of [0, 1] as const) {
    if (tb.mustSwitch(side)) events.push(...tb.autoForceSwitch(side));
  }
  events.push(...tb.takeTurn(tb.chooseAction(0, 'strong'), tb.chooseAction(1)));
  return events;
}

/** Everything a battle remembers, without the machinery that reaches back into it. */
function memory(tb: TeamBattle): unknown {
  // Dice and per-turn scratch are not memory; any other field must survive the fork.
  const skipped = ['core', 'rng', 'switchSnapshots', 'pivotTo'];
  const rest = Object.entries(tb).filter(([key]) => !skipped.includes(key));
  const { core } = tb as unknown as Record<string, unknown>;
  return { rest, deferred: (core as { deferredEntry: Set<number> }).deferredEntry };
}

describe('TeamBattle.fork', () => {
  it.each(CASES)('plays on exactly like the original with %s', (_name, opts) => {
    let turns = 0;
    for (let seed = 0; seed < 12; seed++) {
      const tb = make(opts, seed);
      while (!tb.state.finished && turns++ < 600) {
        const fork = tb.fork();
        expect(memory(fork)).toEqual(memory(tb));
        expect(step(fork)).toEqual(step(tb));
      }
    }
    expect(turns).toBeGreaterThan(20);
  });

  it('leaves the original alone, dice included', () => {
    for (const [, opts] of CASES) {
      const tb = make(opts, 3);
      const twin = make(opts, 3);
      for (let i = 0; i < 30 && !tb.state.finished; i++) {
        const fork = tb.fork(`what-if-${i}`);
        for (let j = 0; j < 4 && !fork.state.finished; j++) step(fork);
        expect(step(tb)).toEqual(step(twin));
      }
    }
  });
});
