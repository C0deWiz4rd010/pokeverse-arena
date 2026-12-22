import { describe, expect, it } from 'vitest';
import type { Battler } from '../engine';
import { GAUNTLET } from './elite-four';
import { parseGauntletRun } from './gauntlet-run';
import { flatStats, makeBattler, makeMove } from '../../../testing/battle';

const mon = (id: number): Battler =>
  makeBattler({
    id,
    name: `m${id}`,
    level: 75,
    stats: flatStats(200, 50),
    moves: [makeMove({ name: 'tackle' })],
  });

describe('parseGauntletRun', () => {
  const good = {
    index: 2,
    playerHp: [150, 0, 999],
    playerTeam: [mon(1), mon(2), mon(3)],
    runSalt: 'g-1',
    inProgress: true,
    attempts: { 'gauntlet-x': 2, bad: -1 },
  };

  it('restores a run, clamping HP to each member and keeping valid attempt counts', () => {
    const run = parseGauntletRun(JSON.parse(JSON.stringify(good)) as unknown)!;
    expect(run.index).toBe(2);
    expect(run.playerHp).toEqual([150, 0, 200]);
    expect(run.inProgress).toBe(true);
    expect(run.attempts).toEqual({ 'gauntlet-x': 2 });
  });

  it('rejects unusable runs', () => {
    expect(parseGauntletRun(null)).toBeNull();
    expect(parseGauntletRun({ ...good, index: GAUNTLET.length })).toBeNull();
    expect(parseGauntletRun({ ...good, playerTeam: [] })).toBeNull();
    expect(parseGauntletRun({ ...good, playerHp: [0, 0, 0] })).toBeNull(); // nobody standing
  });
});
