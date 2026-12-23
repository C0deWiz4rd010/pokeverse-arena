import { describe, expect, it } from 'vitest';
import { TeamBattle } from './team-battle';
import type { Battler, BattleMove } from './battle-types';

const tackle: BattleMove = {
  name: 'Tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
};
const weak: BattleMove = {
  name: 'Tap',
  type: 'normal',
  power: 5,
  accuracy: 100,
  damageClass: 'physical',
};
const sd: BattleMove = {
  name: 'Swords Dance',
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  boosts: { attack: 2 },
};

function mk(o: Partial<Battler>): Battler {
  return {
    id: 1,
    name: 'Mon',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 250,
      attack: 120,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    },
    moves: [tackle],
    ...o,
  };
}

const move = (i: number) => ({ type: 'move' as const, index: i });
const swap = (to: number) => ({ type: 'switch' as const, to });

describe('TeamBattle', () => {
  it('ends when a whole party faints and reports the winner', () => {
    const teamA = [mk({ name: 'A1', stats: { ...mk({}).stats, attack: 250, speed: 200 } })];
    const teamB = [mk({ name: 'B1', stats: { ...mk({}).stats, hp: 30, defense: 1, speed: 1 } })];
    const tb = new TeamBattle(teamA, teamB, 'win');
    let guard = 0;
    while (!tb.state.finished && guard++ < 50) tb.takeTurn(move(0), move(0));
    expect(tb.state.finished).toBe(true);
    expect(tb.state.winner).toBe(0);
  });

  it('chooses with the tier asked for, not only its own', () => {
    const ember: BattleMove = { ...tackle, name: 'Ember', type: 'fire', power: 60 };
    const tb = new TeamBattle(
      [mk({ name: 'A', moves: [ember], teraType: 'fire' })],
      [mk({ name: 'B', stats: { ...mk({}).stats, hp: 40 } })],
      'tier',
      { aiTier: 'basic' },
    );
    tb.active(1).currentHp = 30;
    expect(tb.chooseAction(0)).toEqual({ type: 'move', index: 0 });
    expect(tb.chooseAction(0, 'strong')).toEqual({ type: 'move', index: 0, tera: true });
  });

  it('is deterministic for a given seed', () => {
    const run = () => {
      const tb = new TeamBattle(
        [mk({ name: 'A1', stats: { ...mk({}).stats, speed: 130 } }), mk({ name: 'A2' })],
        [mk({ name: 'B1' }), mk({ name: 'B2', stats: { ...mk({}).stats, speed: 80 } })],
        'repro',
      );
      let guard = 0;
      while (!tb.state.finished && guard++ < 80) {
        if (tb.mustSwitch(0)) tb.autoForceSwitch(0);
        if (tb.mustSwitch(1)) tb.autoForceSwitch(1);
        if (tb.state.finished) break;
        tb.takeTurn(tb.chooseAction(0), tb.chooseAction(1));
      }
      return [tb.hp(0), tb.hp(1), tb.state.winner];
    };
    expect(run()).toEqual(run());
  });

  it('switches the active Pokémon and resets its stat stages on the way out', () => {
    const teamA = [
      mk({ name: 'Lead', moves: [sd, tackle], stats: { ...mk({}).stats, speed: 200 } }),
      mk({ name: 'Bench' }),
    ];
    const teamB = [mk({ name: 'Foe', moves: [weak], stats: { ...mk({}).stats, speed: 1 } })];
    const tb = new TeamBattle(teamA, teamB, 'switch');
    tb.takeTurn(move(0), move(0)); // Lead uses Swords Dance → +2 Attack
    expect(tb.active(0).stages.attack).toBe(2);
    tb.takeTurn(swap(1), move(0)); // switch Lead → Bench
    expect(tb.active(0).battler.name).toBe('Bench');
    expect(teamA[0]!.stats.hp).toBeGreaterThan(0);
    // The switched-out Lead's stages were cleared.
    expect(tb.state.parties[0][0]!.stages.attack).toBe(0);
  });

  it('bites a switch-in with Stealth Rock', () => {
    const teamA = [
      mk({ name: 'Lead', stats: { ...mk({}).stats, speed: 200 } }),
      mk({ name: 'Fire', types: ['fire'] }),
    ];
    const teamB = [mk({ name: 'Foe', moves: [weak], stats: { ...mk({}).stats, speed: 1 } })];
    const tb = new TeamBattle(teamA, teamB, 'rocks');
    tb.state.field.hazards[0] = { 'stealth-rock': 1, spikes: 0, 'toxic-spikes': 0 };
    tb.takeTurn(swap(1), move(0)); // Fire (weak to Rock) switches in
    // Fire takes 1/4 from Stealth Rock plus the foe's weak tackle.
    expect(tb.active(0).currentHp).toBeLessThan(tb.active(0).maxHp);
  });

  it('fires Intimidate when a Pokémon switches in', () => {
    const teamA = [
      mk({ name: 'Lead', stats: { ...mk({}).stats, speed: 200 } }),
      mk({ name: 'Scary', ability: 'intimidate' }),
    ];
    const teamB = [mk({ name: 'Foe', moves: [weak], stats: { ...mk({}).stats, speed: 1 } })];
    const tb = new TeamBattle(teamA, teamB, 'intim');
    tb.takeTurn(swap(1), move(0));
    expect(tb.active(1).stages.attack).toBe(-1);
  });

  it('lets one side pass while the other still attacks', () => {
    const teamA = [mk({ name: 'A', stats: { ...mk({}).stats, speed: 1 } })];
    const teamB = [
      mk({ name: 'B', moves: [tackle], stats: { ...mk({}).stats, attack: 200, speed: 200 } }),
    ];
    const tb = new TeamBattle(teamA, teamB, 'pass');
    const beforeA = tb.active(0).currentHp;
    const beforeB = tb.active(1).currentHp;
    tb.takeTurn({ type: 'pass' }, { type: 'move', index: 0 });
    expect(tb.active(0).currentHp).toBeLessThan(beforeA); // foe hit us
    expect(tb.active(1).currentHp).toBe(beforeB); // we did nothing
  });

  it('opens in a configured gym field (weather/terrain)', () => {
    const tb = new TeamBattle([mk({ name: 'A' })], [mk({ name: 'B' })], 'field', {
      field: { weather: 'rain', terrain: 'grassy' },
    });
    expect(tb.state.field.weather).toBe('rain');
    expect(tb.state.field.terrain).toBe('grassy');
  });

  it('keeps weather on the field across a switch', () => {
    const teamA = [
      mk({ name: 'Sun', ability: 'drought', stats: { ...mk({}).stats, speed: 200 } }),
      mk({ name: 'Bench' }),
    ];
    const teamB = [mk({ name: 'Foe', moves: [weak], stats: { ...mk({}).stats, speed: 1 } })];
    const tb = new TeamBattle(teamA, teamB, 'wx');
    tb.takeTurn(move(0), move(0));
    expect(tb.state.field.weather).toBe('sun');
    tb.takeTurn(swap(1), move(0));
    expect(tb.state.field.weather).toBe('sun'); // persists across the switch
  });

  it('carries start statuses onto living members (sleepers get sleep turns)', () => {
    const teamA = [mk({ name: 'Poisoned' }), mk({ name: 'Sleeper' }), mk({ name: 'Down' })];
    const teamB = [mk({ name: 'Foe' })];
    const tb = new TeamBattle(teamA, teamB, 'carry', {
      startHpA: [200, 200, 0],
      startStatusA: ['poison', 'sleep', 'burn'],
    });
    expect(tb.state.parties[0][0]!.status).toBe('poison');
    expect(tb.state.parties[0][1]!.status).toBe('sleep');
    expect(tb.state.parties[0][1]!.sleepTurns).toBeGreaterThan(0);
    // A fainted member never receives a carried status.
    expect(tb.state.parties[0][2]!.status).toBe('none');
  });

  it('CPU switching follows the Inverse Cup chart', () => {
    const water: BattleMove = { ...tackle, name: 'Surf', type: 'water', damageClass: 'special' };
    const cpu = () => [
      mk({ name: 'Fire', types: ['fire'] }),
      mk({ name: 'Grass', types: ['grass'] }),
    ];
    const foe = [mk({ name: 'Water', types: ['water'], moves: [water] })];
    // Normal chart: Water hits Fire hard → switch to the Grass type, which resists it.
    expect(new TeamBattle(foe, cpu(), 'sw').chooseAction(1)).toEqual(swap(1));
    // Inverse: Water is resisted by Fire, and Grass would now be weak — stay in.
    const inverse = new TeamBattle(foe, cpu(), 'sw', { rules: { inverse: true } });
    expect(inverse.chooseAction(1).type).toBe('move');
  });

  it('CPU switching skips a candidate the entry hazards would knock out', () => {
    const water: BattleMove = { ...tackle, name: 'Surf', type: 'water', damageClass: 'special' };
    const cpu = [
      mk({ name: 'Fire', types: ['fire'] }),
      mk({ name: 'Grass', types: ['grass'] }),
      mk({ name: 'Dragon', types: ['dragon'] }),
    ];
    const tb = new TeamBattle([mk({ types: ['water'], moves: [water] })], cpu, 'hz', {
      startHpB: [250, 20, 250],
    });
    tb.state.field.hazards[1] = { 'stealth-rock': 1, spikes: 3, 'toxic-spikes': 0 };
    expect(tb.chooseAction(1)).toEqual(swap(2));
  });

  it('CPU does not switch twice in a row (no ping-pong)', () => {
    const water: BattleMove = { ...tackle, name: 'Surf', type: 'water', damageClass: 'special' };
    const fire: BattleMove = { ...tackle, name: 'Flamethrower', type: 'fire' };
    const cpu = [mk({ name: 'Fire', types: ['fire'] }), mk({ name: 'Grass', types: ['grass'] })];
    const foe = [
      mk({ name: 'Water', types: ['water'], moves: [water] }),
      mk({ name: 'Flame', types: ['fire'], moves: [fire] }),
    ];
    const tb = new TeamBattle(foe, cpu, 'pp');
    const first = tb.chooseAction(1);
    expect(first).toEqual(swap(1)); // Fire → Grass against the Water type
    tb.takeTurn(swap(1), first); // …while the player brings in its Fire type
    expect(tb.active(1).battler.name).toBe('Grass');
    // Grass is now outmatched and Fire would resist — but it switched last turn.
    expect(tb.chooseAction(1).type).toBe('move');
    tb.takeTurn(move(0), move(0));
    expect(tb.chooseAction(1)).toEqual(swap(0)); // a turn later it may switch again
  });

  it('the CPU Terastallizes when its Tera type turns a weakness into a resistance', () => {
    const fire: BattleMove = { ...tackle, name: 'Flamethrower', type: 'fire' };
    const grass = mk({ name: 'Grass', types: ['grass'], teraType: 'water' });
    const tb = new TeamBattle([mk({ types: ['fire'], moves: [fire] })], [grass], 'tera');
    expect(tb.chooseAction(1)).toMatchObject({ type: 'move', tera: true });
    const basic = new TeamBattle([mk({ types: ['fire'], moves: [fire] })], [{ ...grass }], 'tera', {
      aiTier: 'basic',
    });
    expect(basic.chooseAction(1)).not.toHaveProperty('tera');
    const noTera = new TeamBattle(
      [mk({ types: ['fire'], moves: [fire] })],
      [mk({ types: ['grass'] })],
      't',
    );
    expect(noTera.chooseAction(1)).not.toHaveProperty('tera');
  });

  it('ticks residual damage from a carried-in poison at end of turn', () => {
    const teamA = [mk({ name: 'Poisoned', moves: [weak] })];
    const teamB = [
      mk({ name: 'Foe', moves: [weak], stats: { ...mk({}).stats, attack: 1, speed: 1 } }),
    ];
    const tb = new TeamBattle(teamA, teamB, 'psn', { startStatusA: ['poison'] });
    const before = tb.active(0).currentHp;
    tb.takeTurn(move(0), move(0));
    // Foe's weak hit alone is small — the 1/8 max-HP poison residual dominates.
    expect(before - tb.active(0).currentHp).toBeGreaterThanOrEqual(Math.floor(250 / 8));
  });
});
