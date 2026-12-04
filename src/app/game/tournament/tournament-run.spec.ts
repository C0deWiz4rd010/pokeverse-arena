import { describe, expect, it } from 'vitest';
import type { Battler } from '../engine';
import { buildBracket, reportResult } from './bracket';
import { League } from './league';
import { makeTrainer } from './trainers';
import { parseTournamentRun, type TournamentRunSnapshot } from './tournament-run';
import type { Trainer } from './types';

const mon = (id: number): Battler => ({
  id,
  name: `m${id}`,
  level: 50,
  types: ['normal'],
  stats: {
    hp: 100,
    attack: 60,
    defense: 60,
    'special-attack': 60,
    'special-defense': 60,
    speed: 60,
  },
  moves: [{ name: 'tackle', type: 'normal', power: 40, accuracy: 100, damageClass: 'physical' }],
});

const field = (n: number): Trainer[] =>
  Array.from({ length: n }, (_, i) => makeTrainer(i, i === 0, [mon(i + 1)]));

const roundTrip = (snap: TournamentRunSnapshot) =>
  parseTournamentRun(JSON.parse(JSON.stringify(snap)) as unknown);

describe('parseTournamentRun', () => {
  const base = (over: Partial<TournamentRunSnapshot>): TournamentRunSnapshot => ({
    modeId: 'classic',
    format: 'single-elim',
    monoType: null,
    runSalt: 'cup-1',
    field: field(16),
    bracket: null,
    league: null,
    carry: {},
    pick: null,
    pickLocked: false,
    inProgress: null,
    attempts: {},
    ...over,
  });

  it('round-trips a knockout run and re-links bracket trainers to the field', () => {
    const f = field(16);
    const bracket = reportResult(buildBracket(f), 'r16-1', 0);
    const parsed = roundTrip(
      base({
        field: f,
        bracket,
        inProgress: 'r16-0',
        attempts: { 'r16-0': 1 },
        carry: { player: [5] },
      }),
    )!;
    expect(parsed).not.toBeNull();
    expect(parsed.bracket!.rounds.qf[0]!.b).toBe(parsed.field.find((t) => t.id === 'cpu-2'));
    expect(parsed.inProgress).toBe('r16-0');
    expect(parsed.attempts).toEqual({ 'r16-0': 1 });
    expect(parsed.carry).toEqual({ player: [5] });
  });

  it('round-trips a league season', () => {
    const f = field(4);
    const lg = new League('round-robin', f, 1, null);
    lg.advance();
    const parsed = roundTrip(base({ format: 'round-robin', field: f, league: lg.toState() }))!;
    expect(parsed.league!.standings).toHaveLength(4);
    expect(parsed.league!.fixtures.length).toBeGreaterThan(0);
  });

  it('rejects unusable snapshots', () => {
    expect(parseTournamentRun(null)).toBeNull();
    expect(parseTournamentRun({ ...base({}), modeId: 'nope' })).toBeNull();
    expect(roundTrip(base({ bracket: null }))).toBeNull(); // knockout without a bracket
    expect(
      roundTrip(base({ field: field(16).map((t) => ({ ...t, isPlayer: false })) })),
    ).toBeNull();
    const noTeam = field(16).map((t, i) => (i === 3 ? { ...t, team: [] } : t));
    expect(roundTrip(base({ field: noTeam, bracket: buildBracket(noTeam) }))).toBeNull();
  });

  it('drops a crystal-ball pick of an unknown trainer', () => {
    const f = field(16);
    const parsed = roundTrip(
      base({
        field: f,
        bracket: buildBracket(f),
        pick: { trainerId: 'ghost', name: 'x', avatar: '', mult: 3, payout: 60 },
      }),
    )!;
    expect(parsed.pick).toBeNull();
  });
});
