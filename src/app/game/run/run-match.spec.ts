import { describe, expect, it } from 'vitest';
import type { Battler } from '../engine';
import {
  dummyMatch,
  healFractions,
  playerTrainer,
  readBackHp,
  runFoe,
  runMatchSetup,
  startHpFor,
} from './run-match';

const mon = (id: number, hp = 100): Battler => ({
  id,
  name: `m${id}`,
  level: 50,
  types: ['normal'],
  stats: { hp, attack: 50, defense: 50, 'special-attack': 50, 'special-defense': 50, speed: 50 },
  moves: [{ name: 'tackle', type: 'normal', power: 40, accuracy: 100, damageClass: 'physical' }],
});

describe('run match helpers', () => {
  it('builds the player, a foe with the shared avatar and a full setup', () => {
    const player = playerTrainer([mon(1)], true, 'Climber');
    const foe = runFoe('Rival Rex', 'Challenger', [mon(2)]);
    expect(player).toMatchObject({ id: 'player', isPlayer: true, title: 'Climber' });
    expect(foe.avatar).toContain('dicebear');
    const setup = runMatchSetup({ matchId: 'spire-3', player, foe, seed: 'run:spire-3#0' });
    expect(setup.match).toEqual(dummyMatch('spire-3', player, foe));
    expect(setup.playerTeam).toBe(player.team);
    expect(setup.seed).toBe('run:spire-3#0');
    expect('aiTier' in setup).toBe(false);
  });

  it('keeps fainted members at 0 HP and never rounds a survivor down to 0', () => {
    expect(startHpFor([mon(1), mon(2), mon(3, 300)], [0, 0.001, 0.5])).toEqual([0, 1, 150]);
    expect(startHpFor([mon(1)], [])).toEqual([100]); // a missing entry is full health
  });

  it('reads HP back as fractions and keeps members that sat the fight out', () => {
    const fought = [mon(1, 200), mon(2)];
    expect(readBackHp(fought, [50, 0], [1, 1, 0.4], 3)).toEqual([0.25, 0, 0.4]);
  });

  it('heals by a fraction (reviving the fainted) and caps at full', () => {
    expect(healFractions([0, 0.8], 0.5)).toEqual([0.5, 1]);
  });
});
