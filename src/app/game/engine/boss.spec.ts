import { describe, expect, it } from 'vitest';
import { BOSS_SCRIPTS, type BossScriptId } from './boss';
import { TeamBattle, type TeamBattleOptions } from './team-battle';
import type { BattleEvent, Battler, BattleMove } from './battle-types';

function attack(name: string, power: number, o: Partial<BattleMove> = {}): BattleMove {
  return { name, type: 'normal', power, accuracy: 100, damageClass: 'physical', ...o };
}
function status(name: string, o: Partial<BattleMove>): BattleMove {
  return { name, type: 'normal', power: 0, accuracy: 0, damageClass: 'status', ...o };
}

const tap = attack('Tap', 1);
const blast = attack('Blast', 250);
const smash = attack('Smash', 60);
const jab = attack('Jab', 20);

function mk(o: Partial<Battler> & { speed?: number; hp?: number; atk?: number }): Battler {
  const { speed = 100, hp = 300, atk = 100, ...rest } = o;
  return {
    id: 1,
    name: 'Mon',
    level: 50,
    types: ['normal'],
    stats: {
      hp,
      attack: atk,
      defense: 100,
      'special-attack': 80,
      'special-defense': 100,
      speed,
    },
    moves: [tap, blast],
    ...rest,
  };
}
const hero = (o: Parameters<typeof mk>[0] = {}) => mk({ name: 'Hero', speed: 200, ...o });
const ace = (o: Parameters<typeof mk>[0] = {}) =>
  mk({ name: 'Ace', speed: 50, moves: [jab, smash], ...o });

const use = (index: number) => ({ type: 'move' as const, index });
const pass = { type: 'pass' as const };

function fight(boss: BossScriptId, a: Battler, b: Battler, opts: TeamBattleOptions = {}) {
  return new TeamBattle([a], [b], 'boss', { ...opts, boss });
}
/** One turn with the foe's own choice, which honours an announced strike. */
const turn = (tb: TeamBattle, mine = use(0)) => tb.takeTurn(mine, tb.chooseAction(1));
const texts = (events: BattleEvent[]) => events.flatMap((e) => ('text' in e ? [e.text] : []));
const half = (tb: TeamBattle) => Math.floor(tb.active(1).maxHp * 0.5);
/** Put the ace just above the barrier, so the next tap starts the phase. */
function wound(tb: TeamBattle): void {
  tb.active(1).currentHp = half(tb) + 1;
}

describe('boss barrier', () => {
  it('holds a one-hit knockout at half HP and says so', () => {
    const tb = fight('fury', hero({ atk: 999 }), ace());
    const events = turn(tb, use(1));
    expect(tb.active(1).currentHp).toBe(half(tb));
    expect(texts(events)).toContain("Ace's barrier holds!");
  });

  it('stops every further strike of a multi-hit move', () => {
    const flurry = attack('Flurry', 250, { multiHit: [3, 3] });
    const tb = fight('fury', hero({ atk: 999, moves: [flurry] }), ace());
    const hits = turn(tb).filter((e) => e.kind === 'damage' && e.side === 1);
    expect(hits.map((e) => e.kind === 'damage' && e.amount)).toEqual([150, 0, 0]);
  });

  it('caps one-hit KO moves and residual damage', () => {
    const fissure = attack('Fissure', 1, { ohko: true, accuracy: 0 });
    const tb = fight('fury', hero({ moves: [fissure] }), ace());
    turn(tb);
    expect(tb.active(1).currentHp).toBe(half(tb));

    const burned = fight('fury', hero(), ace(), { startStatusB: ['toxic'] });
    wound(burned);
    burned.active(1).toxicCounter = 8;
    burned.takeTurn(pass, pass);
    expect(burned.active(1).currentHp).toBe(half(burned));
    expect(burned.state.boss?.fired).toBe(true);
  });

  it('is gone once the phase has started', () => {
    const tb = fight('fury', hero({ atk: 999 }), ace());
    turn(tb, use(1));
    turn(tb, use(1));
    expect(tb.state.finished).toBe(true);
    expect(tb.state.winner).toBe(0);
  });

  it('cannot be left up by an end-of-turn heal', () => {
    const tb = fight('fury', hero({ atk: 999 }), ace({ item: 'leftovers' }));
    turn(tb, use(1));
    expect(tb.active(1).currentHp).toBeGreaterThan(half(tb));
    expect(tb.state.boss?.fired).toBe(true);
  });
});

describe('boss phase and strike', () => {
  it('fires once and announces the strongest attack', () => {
    const tb = fight('fury', hero(), ace());
    wound(tb);
    const events = turn(tb);
    expect(events.filter((e) => e.kind === 'phase')).toHaveLength(1);
    expect(events.find((e) => e.kind === 'intent')).toMatchObject({
      move: 'Smash',
      type: 'normal',
    });
    expect(tb.state.boss?.strike).toEqual({ moveIndex: 1, turn: 2 });
    expect(tb.active(1).stages.attack).toBe(1);
    expect(tb.active(1).stages['special-attack']).toBe(1);
    expect(turn(tb).some((e) => e.kind === 'phase')).toBe(false);
  });

  it('never announces a move that works out its own power', () => {
    const gyro = attack('Gyro', 150, { powerFn: 'gyro-ball' });
    const tb = fight('snare', hero(), ace({ moves: [gyro, jab] }));
    wound(tb);
    turn(tb);
    expect(tb.state.boss?.strike?.moveIndex).toBe(1);
  });

  it('strikes with half again the power, whatever the caller asks for, then recharges', () => {
    const tb = fight('snare', hero(), ace());
    wound(tb);
    turn(tb);
    expect(tb.chooseAction(1)).toEqual(use(1));
    const plain = tb.fork('same');
    plain.state.boss!.strike = null;
    const boosted = tb.fork('same');
    const lost = (b: TeamBattle) => {
      const before = b.active(0).currentHp;
      b.takeTurn(pass, use(1));
      return before - b.active(0).currentHp;
    };
    expect(lost(boosted) / lost(plain)).toBeCloseTo(1.5, 1);

    const events = tb.takeTurn(pass, use(0));
    expect(events).toContainEqual({ kind: 'move', side: 1, attacker: 'Ace', move: 'Smash' });
    expect(tb.active(1).volatiles.recharging).toBe(true);
    expect(texts(turn(tb))).toContain('Ace must recharge!');
  });

  it('keeps the recharge when the strike runs into Protect', () => {
    const guard = status('Protect', { protect: true, priority: 4, target: 'self' });
    const tb = fight('fury', hero({ moves: [tap, guard] }), ace());
    wound(tb);
    turn(tb);
    const before = tb.active(0).currentHp;
    expect(texts(turn(tb, use(1)))).toContain('Hero protected itself!');
    expect(tb.active(0).currentHp).toBe(before);
    expect(tb.active(1).volatiles.recharging).toBe(true);
  });

  it('loses the strike without a recharge when the ace cannot move', () => {
    const tb = fight('fury', hero(), ace());
    wound(tb);
    turn(tb);
    tb.active(1).status = 'sleep';
    tb.active(1).sleepTurns = 3;
    const events = turn(tb);
    expect(events.some((e) => e.kind === 'move' && e.side === 1)).toBe(false);
    expect(tb.active(1).volatiles.recharging).toBe(false);
    expect(tb.state.boss?.strike).toBeNull();
  });

  it('drops the strike for an Encore that lands first', () => {
    const encore = status('Encore', { encore: true });
    const tb = fight('fury', hero({ moves: [tap, encore] }), ace());
    wound(tb);
    tb.takeTurn(use(0), use(0));
    expect(tb.state.boss?.strike?.moveIndex).toBe(1);
    const events = turn(tb, use(1));
    expect(events).toContainEqual({ kind: 'move', side: 1, attacker: 'Ace', move: 'Jab' });
    expect(tb.active(1).volatiles.recharging).toBe(false);
  });

  it('fires for a benched ace, without a strike', () => {
    const tb = new TeamBattle([hero()], [mk({ name: 'First' }), ace()], 'bench', {
      boss: 'fury',
    });
    tb.state.parties[1][1]!.currentHp = 100;
    const events = tb.takeTurn(pass, pass);
    expect(events.some((e) => e.kind === 'phase')).toBe(true);
    expect(events.some((e) => e.kind === 'intent')).toBe(false);
    expect(tb.state.boss?.fired).toBe(true);
  });
});

describe('boss scripts', () => {
  function phase(script: BossScriptId, a = hero(), b = ace()) {
    const tb = fight(script, a, b);
    wound(tb);
    const events = turn(tb);
    return { tb, events };
  }

  it('snare lays Stealth Rock under the player', () => {
    expect(phase('snare').tb.state.field.hazards[0]['stealth-rock']).toBe(1);
  });

  it('storm calls weather from the first type of the ace', () => {
    expect(phase('storm', hero(), ace({ types: ['water'] })).tb.state.field.weather).toBe('rain');
    expect(phase('storm', hero(), ace({ types: ['fire'] })).tb.state.field.weather).toBe('sun');
    expect(phase('storm', hero(), ace({ types: ['rock'] })).tb.state.field.weather).toBe('sand');
  });

  it('bastion raises the screen that blunts the foe, for three turns', () => {
    const { tb } = phase('bastion');
    expect(tb.state.field.screens[1].reflect).toBe(3);
    expect(tb.state.field.screens[1]['light-screen']).toBe(0);
  });

  it('renew cures and heals', () => {
    const tb = fight('renew', hero(), ace(), { startStatusB: ['paralysis'] });
    wound(tb);
    tb.takeTurn(use(0), pass);
    expect(tb.active(1).status).toBe('none');
    expect(tb.active(1).currentHp).toBeGreaterThan(half(tb));
  });

  it('gives every script the same trigger and strike strength', () => {
    for (const script of Object.values(BOSS_SCRIPTS)) {
      expect([script.at, script.strikeScale]).toEqual([0.5, 1.5]);
    }
  });
});

describe('locked setups', () => {
  const bench = () => [hero(), mk({ name: 'Bench' })];

  it('still lets a pivot move switch: only switching by choice is blocked', () => {
    const turn = { ...hero().moves[0]!, name: 'U-turn', pivot: true };
    const team = [hero({ moves: [turn] }), mk({ name: 'Bench' })];
    const tb = new TeamBattle(team, [ace()], 'pivot', { noSwitch: true });
    tb.takeTurn({ type: 'move', index: 0, pivotTo: 1 }, use(0));
    expect(tb.active(0).battler.name).toBe('Bench');
  });

  it('keeps the player in, but not after a knockout', () => {
    const tb = new TeamBattle(bench(), [ace()], 'stay', { noSwitch: true });
    expect([tb.canSwitch(0), tb.canSwitch(1)]).toEqual([false, true]);
    tb.takeTurn({ type: 'switch', to: 1 }, use(0));
    expect(tb.active(0).battler.name).toBe('Hero');
    tb.active(0).currentHp = 0;
    tb.forceSwitch(0, 1);
    expect(tb.active(0).battler.name).toBe('Bench');
  });

  it('takes the Tera from the player only', () => {
    const tb = new TeamBattle(bench(), [ace()], 'dim', { teraLocked: true });
    expect([tb.canTerastallize(0), tb.canTerastallize(1)]).toEqual([false, true]);
  });
});
