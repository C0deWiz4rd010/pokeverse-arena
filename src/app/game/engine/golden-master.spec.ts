import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { Battle } from './battle';
import type { BattleEvent } from './battle-types';
import { hash, makeMechMon, makeMon } from './golden-fixtures';
import hashesJson from './golden-master.hashes.json';
import { TeamBattle, type TeamAction } from './team-battle';

/**
 * Replay guard for the battle engines: a fixed set of seeded random matchups is fought to the
 * end and the whole event log is hashed. Refactors of the engine internals must keep every hash
 * identical. The expected hashes live in `golden-master.hashes.json`; a failure names the seed.
 *
 * An intended mechanics change regenerates them — no source edit needed:
 *
 *   PowerShell: $env:GOLDEN_UPDATE='1'; npx ng test --no-watch --include src/app/game/engine/golden-master.spec.ts; Remove-Item Env:GOLDEN_UPDATE
 *   bash:       GOLDEN_UPDATE=1 npx ng test --no-watch --include src/app/game/engine/golden-master.spec.ts
 *
 * Update mode rewrites the JSON (and clears its `stale` flag); commit it with the change and say
 * in the commit why the replays changed. A JSON marked `stale` fails the suite until regenerated.
 */
interface GoldenHashes {
  readonly note: string;
  readonly stale: boolean;
  readonly duel: readonly string[];
  readonly team: readonly string[];
  /** Replays over the second pool (pivots, Substitute, screens, Tera, recoil …). */
  readonly mechDuel: readonly string[];
  readonly mechTeam: readonly string[];
}

interface NodeLike {
  readonly env?: Readonly<Record<string, string | undefined>>;
  cwd?(): string;
}

const nodeProcess = (globalThis as unknown as { process?: NodeLike }).process;
const UPDATE = nodeProcess?.env?.['GOLDEN_UPDATE'] === '1';
const HASHES_PATH = 'src/app/game/engine/golden-master.hashes.json';
const EXPECTED: GoldenHashes = hashesJson;

/** Write the fresh hashes over the JSON file (Node only; the specifier stays out of the bundle). */
async function writeHashes(json: string): Promise<boolean> {
  try {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      writeFileSync(path: string, data: string): void;
    };
    const root = nodeProcess?.cwd?.() ?? '.';
    fs.writeFileSync(`${root}/${HASHES_PATH}`, json);
    return true;
  } catch {
    return false;
  }
}

function duel(seed: number): string {
  const rng = new SeededRng(`gm-duel-${seed}`);
  const battle = new Battle(makeMon(rng, 1), makeMon(rng, 2), `gm-${seed}`, undefined, 'strong');
  const log: BattleEvent[] = [];
  for (let t = 0; t < 40 && !battle.state.finished; t++) {
    log.push(...battle.takeTurn(battle.autoPlayerMove()));
  }
  return hash(log);
}

function team(seed: number): string {
  const rng = new SeededRng(`gm-team-${seed}`);
  const a = [makeMon(rng, 1), makeMon(rng, 2), makeMon(rng, 3)];
  const b = [makeMon(rng, 4), makeMon(rng, 5), makeMon(rng, 6)];
  const tb = new TeamBattle(a, b, `gm-t-${seed}`, { aiTier: 'strong' });
  const log: BattleEvent[] = [];
  for (let t = 0; t < 60 && !tb.state.finished; t++) {
    for (const side of [0, 1] as const) {
      if (tb.mustSwitch(side)) log.push(...tb.autoForceSwitch(side));
    }
    log.push(...tb.takeTurn(tb.chooseAction(0), tb.chooseAction(1)));
  }
  return hash(log);
}

/** Random move choices reach the branches the AI rarely takes; every third seed is AI-driven. */
function mechDuelLog(seed: number): BattleEvent[] {
  const rng = new SeededRng(`gm-mech-duel-${seed}`);
  const tier = seed % 3 === 0 ? 'elite' : 'random';
  const battle = new Battle(
    makeMechMon(rng, 1),
    makeMechMon(rng, 2),
    `gm-m-${seed}`,
    undefined,
    tier,
  );
  const log: BattleEvent[] = [];
  for (let t = 0; t < 40 && !battle.state.finished; t++) {
    log.push(...battle.takeTurn(battle.autoPlayerMove()));
  }
  return log;
}

function mechTeamLog(seed: number): BattleEvent[] {
  const rng = new SeededRng(`gm-mech-team-${seed}`);
  const a = [makeMechMon(rng, 1), makeMechMon(rng, 2), makeMechMon(rng, 3)];
  const b = [makeMechMon(rng, 4), makeMechMon(rng, 5), makeMechMon(rng, 6)];
  const tier = seed % 3 === 0 ? 'elite' : seed % 3 === 1 ? 'strong' : 'random';
  const tb = new TeamBattle(a, b, `gm-mt-${seed}`, { aiTier: tier });
  const log: BattleEvent[] = [];
  const choose = (side: 0 | 1): TeamAction => {
    const bench = tb.benchedSwitches(side);
    if (tier === 'random' && bench.length && rng.chance(0.15))
      return { type: 'switch', to: rng.pick(bench) };
    const action = tb.chooseAction(side);
    if (tier === 'random' && action.type === 'move' && rng.chance(0.15))
      return { ...action, tera: true };
    return action;
  };
  for (let t = 0; t < 60 && !tb.state.finished; t++) {
    for (const side of [0, 1] as const) {
      while (!tb.state.finished && tb.mustSwitch(side)) log.push(...tb.autoForceSwitch(side));
    }
    log.push(...tb.takeTurn(choose(0), choose(1)));
  }
  return log;
}

const mechDuel = (seed: number): string => hash(mechDuelLog(seed));
const mechTeam = (seed: number): string => hash(mechTeamLog(seed));

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const MECH_SEEDS = Array.from({ length: 60 }, (_, i) => i + 1);

describe('golden master', () => {
  it.runIf(UPDATE)('regenerates the expected hashes (GOLDEN_UPDATE=1)', async () => {
    const fresh: GoldenHashes = {
      note: 'Generated by golden-master.spec.ts with GOLDEN_UPDATE=1 — do not edit by hand.',
      stale: false,
      duel: SEEDS.map(duel),
      team: SEEDS.map(team),
      mechDuel: MECH_SEEDS.map(mechDuel),
      mechTeam: MECH_SEEDS.map(mechTeam),
    };
    const json = `${JSON.stringify(fresh, null, 2)}\n`;
    const written = await writeHashes(json);
    // Fallback for runners without file access: paste this into golden-master.hashes.json.
    if (!written) console.log(`GOLDEN HASHES for ${HASHES_PATH}:\n${json}`);
    expect(written, `could not write ${HASHES_PATH}; the hashes were logged instead`).toBe(true);
  });

  it.skipIf(UPDATE)('has current expected hashes (not marked stale)', () => {
    expect(
      EXPECTED.stale,
      `${HASHES_PATH} is marked stale — regenerate it with GOLDEN_UPDATE=1 (see this spec's header)`,
    ).toBe(false);
  });

  it('the mechanics replays reach the features they are meant to guard', () => {
    const events = MECH_SEEDS.flatMap((seed) => [...mechDuelLog(seed), ...mechTeamLog(seed)]);
    const text = events.map((e) => ('text' in e ? e.text : '')).join('\n');
    const kinds = new Set(events.map((e) => e.kind));
    for (const kind of ['tera', 'substitute', 'switch', 'ability', 'item', 'hazard'] as const) {
      expect(kinds, kind).toContain(kind);
    }
    for (const marker of [
      'became confused',
      'hurt itself',
      'drained energy',
      'hit with recoil',
      'Reflect',
      'Light Screen',
      'Aurora Veil',
      'fell for the taunt',
      'is charging up',
      'Rocky Helmet',
      'Life Orb',
      'thawed out',
    ]) {
      expect(text, marker).toContain(marker);
    }
    expect(events.some((e) => e.kind === 'move' && e.move === 'U-turn')).toBe(true);
  });

  describe.runIf(!UPDATE && !EXPECTED.stale)('replays', () => {
    it.each(SEEDS)('1-v-1 duel seed %i identically', (seed) => {
      expect(duel(seed), `duel seed ${seed} diverged`).toBe(EXPECTED.duel[seed - 1]);
    });

    it.each(SEEDS)('3-v-3 team battle seed %i identically', (seed) => {
      expect(team(seed), `team seed ${seed} diverged`).toBe(EXPECTED.team[seed - 1]);
    });

    it.each(MECH_SEEDS)('mechanics duel seed %i identically', (seed) => {
      expect(mechDuel(seed), `mech duel seed ${seed} diverged`).toBe(EXPECTED.mechDuel[seed - 1]);
    });

    it.each(MECH_SEEDS)('mechanics team seed %i identically', (seed) => {
      expect(mechTeam(seed), `mech team seed ${seed} diverged`).toBe(EXPECTED.mechTeam[seed - 1]);
    });
  });
});
