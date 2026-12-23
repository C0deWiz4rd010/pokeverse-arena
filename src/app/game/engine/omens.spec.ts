import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { computeMoveDamage } from './damage';
import { makeMechMon } from './golden-fixtures';
import { OMEN_IDS, omenFor, omenRules, parseOmenId, type OmenId } from './omens';
import { TeamBattle } from './team-battle';
import { freshField, type BattleEvent, type Battler, type BattleMove } from './battle-types';

function attack(name: string, o: Partial<BattleMove> = {}): BattleMove {
  return { name, type: 'normal', power: 60, accuracy: 100, damageClass: 'physical', ...o };
}
const tackle = attack('Tackle');
const slam = attack('Slam', { power: 90 });
const rest: BattleMove = {
  name: 'Rest',
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  selfStatus: 'sleep',
  healing: 1,
  target: 'self',
};

function mk(o: Partial<Battler> & { speed?: number } = {}): Battler {
  const { speed = 100, ...rest_ } = o;
  return {
    id: 1,
    name: 'Mon',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 300,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed,
    },
    moves: [tackle, slam],
    ...rest_,
  };
}

const use = (index: number) => ({ type: 'move' as const, index });
const battle = (omen: OmenId, a = mk({ name: 'A' }), b = mk({ name: 'B' })) =>
  new TeamBattle([a, mk({ name: 'A2' })], [b], 'omen', { rules: omenRules(omen) });
const movers = (events: BattleEvent[]) => events.flatMap((e) => (e.kind === 'move' ? e.side : []));

describe('omenFor', () => {
  it('is fixed by the seed and draws from the pool left after the exclusions', () => {
    expect(omenFor('omen-7-3')).toBe(omenFor('omen-7-3'));
    const excluded = OMEN_IDS.filter((id) => id !== 'minefield');
    expect(omenFor('omen-7-3', excluded)).toBe('minefield');
    expect(omenFor('omen-7-3', OMEN_IDS)).toBeNull();
    const seen = new Set(Array.from({ length: 200 }, (_, i) => omenFor(`s${i}`, ['no-healing'])));
    expect([...seen].sort()).toEqual(OMEN_IDS.filter((id) => id !== 'no-healing').sort());
  });

  it('knows only its own ids', () => {
    expect(parseOmenId('weak-spots')).toBe('weak-spots');
    expect(parseOmenId('anchored')).toBeNull();
    expect(parseOmenId(3)).toBeNull();
  });
});

describe('omens', () => {
  it('are off without an omen list, down to the dice', () => {
    const run = (rules?: { omens: OmenId[] }) => {
      const rng = new SeededRng('plain');
      const team = () => [1, 2, 3].map((i) => makeMechMon(rng, i));
      const tb = new TeamBattle(team(), team(), 'plain', { rules });
      const events: BattleEvent[] = [];
      for (let i = 0; i < 40 && !tb.state.finished; i++) {
        for (const side of [0, 1] as const) {
          if (tb.mustSwitch(side)) events.push(...tb.autoForceSwitch(side));
        }
        events.push(...tb.takeTurn(tb.chooseAction(0), tb.chooseAction(1)));
      }
      return events;
    };
    expect(run({ omens: [] })).toEqual(run());
  });

  it('Mirror Sky swaps strong and weak matchups even without the inverse flag', () => {
    const ghost = mk({ name: 'G', types: ['ghost'] });
    const tb = new TeamBattle([mk()], [ghost], 'm', { rules: { omens: ['mirror-sky'] } });
    const events = tb.takeTurn(use(0), use(0));
    expect(events).toContainEqual(
      expect.objectContaining({ kind: 'damage', side: 1, effectiveness: 2 }),
    );
  });

  it('Backwards Clock lets the slower side move first', () => {
    const tb = battle('backwards-clock', mk({ speed: 200 }), mk({ speed: 10 }));
    expect(movers(tb.takeTurn(use(0), use(0)))).toEqual([1, 0]);
  });

  it('Open Crystals starts everyone as their Tera type and nobody can Terastallize', () => {
    const tb = battle('open-crystals', mk({ teraType: 'fire' }));
    expect(tb.active(0).terastallized).toBe('fire');
    expect(tb.state.parties[0][1]!.terastallized).toBe('normal');
    expect([tb.canTerastallize(0), tb.canTerastallize(1)]).toEqual([false, false]);
  });

  it('Weak Spots halves every hit that is not super-effective', () => {
    const hit = (type: 'normal' | 'rock', omen: boolean) =>
      computeMoveDamage({
        attacker: battle('no-healing').active(0),
        defender: battle('no-healing', mk(), mk({ types: [type] })).active(1),
        field: freshField(),
        move: attack('Kick', { type: 'fighting' }),
        crit: false,
        roll: 1,
        rules: omen ? { omens: ['weak-spots'] } : undefined,
      }).damage;
    expect(hit('rock', true)).toBe(hit('rock', false));
    const ghostFree = computeMoveDamage({
      attacker: battle('no-healing').active(0),
      defender: battle('no-healing').active(1),
      field: freshField(),
      move: attack('Surf', { type: 'water' }),
      crit: false,
      roll: 1,
    }).damage;
    const halved = computeMoveDamage({
      attacker: battle('no-healing').active(0),
      defender: battle('no-healing').active(1),
      field: freshField(),
      move: attack('Surf', { type: 'water' }),
      crit: false,
      roll: 1,
      rules: { omens: ['weak-spots'] },
    }).damage;
    expect(halved).toBeLessThanOrEqual(Math.ceil(ghostFree / 2));
  });

  it('Stage Fright blocks the last move, for the player and the AI', () => {
    const tb = battle('no-repeat');
    tb.takeTurn(use(1), use(1));
    expect([tb.moveLock(0, 0), tb.moveLock(0, 1)]).toEqual([null, 'repeat']);
    expect(tb.chooseAction(1)).toMatchObject({ index: 0 });
    const events = tb.takeTurn(use(1), use(1));
    expect(events).toContainEqual(expect.objectContaining({ side: 0, move: 'Tackle' }));
  });

  it('Stage Fright leaves Struggle every other turn with a single move', () => {
    const tb = battle('no-repeat', mk({ moves: [tackle] }));
    tb.takeTurn(use(0), use(0));
    expect(tb.mustStruggle(0)).toBe(true);
    tb.takeTurn(use(0), use(0));
    expect(tb.mustStruggle(0)).toBe(false);
  });

  it('Stage Fright does not touch a forced move', () => {
    const tb = battle('no-repeat', mk({ item: 'choice-band' }));
    tb.takeTurn(use(1), use(0));
    expect([tb.moveLock(0, 0), tb.moveLock(0, 1)]).toEqual(['forced', null]);
  });

  it('Minefield starts both sides on Stealth Rock and Spikes', () => {
    const tb = battle('minefield');
    for (const side of [0, 1] as const) {
      expect(tb.state.field.hazards[side]).toMatchObject({ 'stealth-rock': 1, spikes: 1 });
    }
    tb.takeTurn({ type: 'switch', to: 1 }, { type: 'pass' });
    expect(tb.active(0).currentHp).toBeLessThan(tb.active(0).maxHp);
  });

  it('Dry Spell stops items, Rest, Regenerator and the AI trying to heal', () => {
    const tb = battle('no-healing', mk({ moves: [rest, tackle], item: 'sitrus-berry' }));
    tb.active(0).currentHp = 100;
    const events = tb.takeTurn(use(0), { type: 'pass' });
    expect(tb.active(0).currentHp).toBe(100);
    expect(tb.active(0).status).toBe('none');
    expect(tb.active(0).itemUsed).toBe(false);
    expect(events).toContainEqual({ kind: 'status', text: 'But it failed!' });
    expect(tb.chooseAction(0)).toMatchObject({ index: 1 });

    const swap = battle('no-healing', mk({ ability: 'regenerator' }));
    swap.active(0).currentHp = 100;
    swap.takeTurn({ type: 'switch', to: 1 }, { type: 'pass' });
    expect(swap.state.parties[0][0]!.currentHp).toBe(100);
  });
});
