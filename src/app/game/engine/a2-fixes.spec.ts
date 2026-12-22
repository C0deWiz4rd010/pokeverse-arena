import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { chooseAiMove, type AiContext } from './ai';
import { Battle } from './battle';
import { freshField, freshVolatiles } from './battle-types';
import type { Battler, BattleEvent, BattleMove, BattleSide } from './battle-types';
import { freshStages } from './stat-stages';
import { TeamBattle } from './team-battle';

const move = (name: string, o: Partial<BattleMove> = {}): BattleMove => ({
  name,
  type: 'normal',
  power: 60,
  accuracy: 0,
  damageClass: 'physical',
  ...o,
});
const status = (name: string, o: Partial<BattleMove> = {}): BattleMove =>
  move(name, { power: 0, damageClass: 'status', ...o });
const tackle = move('Tackle', { flags: { contact: true } });
const splash = status('Splash', { target: 'self' });

type MonOptions = Partial<Omit<Battler, 'stats'>> & { stats?: Partial<Battler['stats']> };
function mon(o: MonOptions = {}): Battler {
  const { stats, ...rest } = o;
  return {
    id: 1,
    name: 'mon',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 200,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
      ...stats,
    },
    moves: [tackle],
    ...rest,
  };
}
const fast = (o: MonOptions = {}): Battler => mon({ ...o, stats: { speed: 200, ...o.stats } });
const slow = (o: MonOptions = {}): Battler => mon({ ...o, stats: { speed: 10, ...o.stats } });

const use = { type: 'move', index: 0 } as const;
const texts = (events: BattleEvent[]): string =>
  events.map((e) => ('text' in e ? e.text : e.kind)).join('\n');
const faints = (events: BattleEvent[], side: 0 | 1): number =>
  events.filter((e) => e.kind === 'faint' && e.side === side).length;
const winnerOf = (events: BattleEvent[]): number | undefined =>
  events.find((e) => e.kind === 'end')?.winner;

describe('A2 engine fixes', () => {
  it('(a) healing never revives a fainted attacker (Drain Punch into a Rocky Helmet)', () => {
    const drain = move('Drain Punch', { drain: 0.5, flags: { contact: true } });
    const tb = new TeamBattle(
      [fast({ moves: [drain] }), mon()],
      [slow({ item: 'rocky-helmet', moves: [splash] })],
      'a',
      { startHpA: [1] },
    );
    const events = tb.takeTurn(use, use);
    expect(tb.hp(0)[0]).toBe(0);
    expect(events.some((e) => e.kind === 'heal' && e.side === 0)).toBe(false);
  });

  describe('(b) a double wipe: whoever fainted first loses', () => {
    const boom = move('Explosion', { power: 250, selfKo: true });
    const edge = move('Double-Edge', { power: 250, recoil: 0.5 });

    for (const side of [0, 1] as const) {
      it(`Explosion user on side ${side} loses (party)`, () => {
        const user = fast({ moves: [boom] });
        const other = slow({ moves: [splash], stats: { hp: 20 } });
        const tb = new TeamBattle(
          side === 0 ? [user] : [other],
          side === 0 ? [other] : [user],
          'b',
        );
        const events = tb.takeTurn(use, use);
        expect(tb.hp(0)).toEqual([0]);
        expect(tb.hp(1)).toEqual([0]);
        // The winner goes on with 1 HP, never with a beaten team.
        const won = tb.state.winner!;
        expect(tb.carriedHp(won)).toEqual([1]);
        expect(tb.carriedHp(won === 0 ? 1 : 0)).toEqual([0]);
        expect(tb.state.winner).toBe(side === 0 ? 1 : 0);
        expect(winnerOf(events)).toBe(tb.state.winner);
      });

      it(`Explosion user on side ${side} loses (duel)`, () => {
        const user = fast({ moves: [boom] });
        const other = slow({ moves: [splash], stats: { hp: 20 } });
        const battle = side === 0 ? new Battle(user, other, 'b') : new Battle(other, user, 'b');
        const events = battle.takeTurn(0, 0);
        expect(battle.state.winner).toBe(side === 0 ? 1 : 0);
        expect(faints(events, 0)).toBe(1);
        expect(faints(events, 1)).toBe(1);
      });

      it(`recoil user on side ${side} wins: its target fainted first`, () => {
        const user = fast({ moves: [edge] });
        const other = slow({ moves: [splash], stats: { hp: 100 } });
        const tb = new TeamBattle(
          side === 0 ? [user] : [other],
          side === 0 ? [other] : [user],
          'b',
          side === 0 ? { startHpA: [1] } : { startHpB: [1] },
        );
        tb.takeTurn(use, use);
        expect(tb.hp(0)).toEqual([0]);
        expect(tb.hp(1)).toEqual([0]);
        expect(tb.state.winner).toBe(side);
      });
    }

    it('end-of-turn chip: the faster Pokémon takes it first and loses', () => {
      const burnOnly = { startStatusA: ['burn'], startStatusB: ['burn'] } as const;
      const tb = new TeamBattle([slow({ moves: [splash] })], [fast({ moves: [splash] })], 'b', {
        ...burnOnly,
        startHpA: [1],
        startHpB: [1],
      });
      tb.takeTurn(use, use);
      expect(tb.state.winner).toBe(0);
    });
  });

  describe('(c) a Substitute hit still counts as damage dealt', () => {
    const sub = status('Substitute', { target: 'self', substitute: true });
    const hitSub = (attack: BattleMove, o: MonOptions = {}, startHp?: number[]) => {
      const tb = new TeamBattle([slow({ moves: [attack], ...o })], [fast({ moves: [sub] })], 'c', {
        startHpA: startHp,
      });
      const events = tb.takeTurn(use, use);
      return { tb, events };
    };

    it('recoil', () => {
      const { tb } = hitSub(move('Edge', { recoil: 0.5 }));
      expect(tb.active(0).currentHp).toBeLessThan(200);
    });
    it('Life Orb', () => {
      expect(texts(hitSub(tackle, { item: 'life-orb' }).events)).toContain('Life Orb');
    });
    it('drain', () => {
      const { tb } = hitSub(move('Drain', { drain: 0.5 }), {}, [100]);
      expect(tb.active(0).currentHp).toBeGreaterThan(100);
    });
    it('but secondary effects and Knock Off stay blocked', () => {
      const attack = move('Knock', {
        knockOff: true,
        secondary: { chance: 100, status: 'burn' },
      });
      const tb = new TeamBattle(
        [slow({ moves: [attack] })],
        [fast({ moves: [sub], item: 'leftovers' })],
        'c',
      );
      tb.takeTurn(use, use);
      expect(tb.active(1).status).toBe('none');
      expect(tb.active(1).battler.item).toBe('leftovers');
    });
  });

  it('(d) 2-5 hit moves land 2/3/4/5 times with 35/35/15/15 %', () => {
    const volley = move('Volley', { power: 1, multiHit: [2, 5] });
    const counts = [0, 0, 0, 0, 0, 0];
    const total = 3000;
    for (let i = 0; i < total; i++) {
      const battle = new Battle(
        fast({ moves: [volley] }),
        slow({ moves: [splash], stats: { hp: 999 } }),
        `d-${i}`,
      );
      counts[battle.takeTurn(0, 0).filter((e) => e.kind === 'damage').length]! += 1;
    }
    expect(counts[2]! / total).toBeCloseTo(0.35, 1);
    expect(counts[3]! / total).toBeCloseTo(0.35, 1);
    expect(counts[4]! / total).toBeGreaterThan(0.12);
    expect(counts[4]! / total).toBeLessThan(0.18);
    expect(counts[5]! / total).toBeGreaterThan(0.12);
    expect(counts[5]! / total).toBeLessThan(0.18);
  });

  describe('(e) no usable move means Struggle', () => {
    it('Taunt with only status moves', () => {
      const tb = new TeamBattle([mon({ moves: [splash] })], [mon({ moves: [splash] })], 'e');
      tb.active(0).volatiles.taunt = 2;
      expect(tb.mustStruggle(0)).toBe(true);
      expect(texts(tb.takeTurn(use, use))).toContain('move');
      expect(tb.active(1).currentHp).toBeLessThan(200);
    });
    it('Assault Vest with only status moves (duel)', () => {
      const battle = new Battle(mon({ moves: [splash], item: 'assault-vest' }), mon(), 'e');
      expect(battle.mustStruggle(0)).toBe(true);
      const events = battle.takeTurn(0, 0);
      expect(events.some((e) => e.kind === 'move' && e.move === 'Struggle')).toBe(true);
    });
    it('a locked-in status move under Taunt', () => {
      const tb = new TeamBattle([mon({ moves: [splash, tackle] })], [mon()], 'e');
      tb.active(0).volatiles.encore = { index: 0, turns: 3 };
      tb.active(0).volatiles.taunt = 3;
      expect(tb.mustStruggle(0)).toBe(true);
    });
  });

  it('(f) Struggle recoil ignores Magic Guard', () => {
    const tb = new TeamBattle(
      [mon({ moves: [{ ...tackle, pp: 0 }], ability: 'magic-guard' })],
      [mon({ moves: [splash] })],
      'f',
    );
    tb.takeTurn(use, use);
    expect(tb.active(0).currentHp).toBe(150);
  });

  it('(g) a Fire move thaws a frozen target (and does not burn it in the same hit)', () => {
    const fire = move('Fire', {
      type: 'fire',
      secondary: { chance: 100, status: 'burn' },
    });
    const tb = new TeamBattle([fast({ moves: [fire] })], [slow({ moves: [splash] })], 'g', {
      startStatusB: ['freeze'],
    });
    // The frozen side passes, so only the hit can thaw it.
    const events = tb.takeTurn(use, { type: 'pass' });
    expect(tb.active(1).status).toBe('none');
    expect(events.some((e) => e.kind === 'cure' && e.side === 1)).toBe(true);
  });

  it('(h) U-turn that knocks out the last foe does not switch', () => {
    const uTurn = move('U-turn', { power: 250, pivot: true });
    for (const pivotTo of [1, undefined] as const) {
      const tb = new TeamBattle(
        [fast({ moves: [uTurn] }), mon()],
        [slow({ stats: { hp: 10 } })],
        'h',
      );
      const events = tb.takeTurn({ type: 'move', index: 0, pivotTo }, use);
      expect(events.some((e) => e.kind === 'switch')).toBe(false);
      expect(tb.state.pendingPivot[0]).toBe(false);
    }
  });

  it('(i) recoil after a Rocky Helmet KO logs no second faint', () => {
    const edge = move('Edge', { recoil: 0.5, flags: { contact: true } });
    const tb = new TeamBattle(
      [fast({ moves: [edge] }), mon()],
      [slow({ item: 'rocky-helmet', moves: [splash] })],
      'i',
      { startHpA: [1] },
    );
    const events = tb.takeTurn(use, use);
    expect(faints(events, 0)).toBe(1);
    expect(texts(events)).not.toContain('recoil');
  });

  describe('(j) a flinch, full paralysis or confusion hit interrupts a charge (Gen 9)', () => {
    const beam = move('Beam', { charge: {} });
    const charging = () => {
      const tb = new TeamBattle([slow({ moves: [beam, tackle] })], [fast()], 'j');
      tb.takeTurn(use, { type: 'pass' });
      expect(tb.forcedMove(0)).toBe(0);
      return tb;
    };

    it('flinch', () => {
      const tb = charging();
      const flinch = move('Flinch', { secondary: { chance: 100, flinch: true } });
      tb.active(1).battler.moves[0] = flinch;
      tb.takeTurn(use, use);
      expect(tb.forcedMove(0)).toBeNull();
    });
    it('full paralysis', () => {
      let interrupted = false;
      for (let i = 0; i < 60 && !interrupted; i++) {
        const tb = new TeamBattle([mon({ moves: [beam] })], [mon()], `j-${i}`);
        tb.takeTurn(use, { type: 'pass' });
        tb.active(0).status = 'paralysis';
        const events = tb.takeTurn(use, { type: 'pass' });
        if (!texts(events).includes("It can't move")) continue;
        interrupted = true;
        expect(tb.forcedMove(0)).toBeNull();
      }
      expect(interrupted).toBe(true);
    });
  });
});

/* ----------------------------------------------------------------------- AI */

function side(o: MonOptions = {}): BattleSide {
  const battler = mon(o);
  return {
    battler,
    currentHp: battler.stats.hp,
    maxHp: battler.stats.hp,
    pp: battler.moves.map(() => Infinity),
    status: 'none',
    sleepTurns: 0,
    toxicCounter: 0,
    stages: freshStages(),
    volatiles: freshVolatiles(),
    itemUsed: false,
  };
}
const ctx = (
  attacker: BattleSide,
  defender: BattleSide,
  o: Partial<AiContext> = {},
): AiContext => ({
  attacker,
  defender,
  field: freshField(),
  rng: new SeededRng('ai'),
  attackerIndex: 1,
  defenderBench: 1,
  ...o,
});

describe('A2 AI fixes', () => {
  it('never scores Aurora Veil without snow', () => {
    const veil = status('Aurora Veil', { target: 'self', setsScreen: 'aurora-veil' });
    const attacker = side({ moves: [veil, move('Weak', { power: 10 })] });
    expect(chooseAiMove(ctx(attacker, side()), 'strong')).toBe(1);
  });

  it('gives a priority attack 0 against a grounded foe in Psychic Terrain', () => {
    const quick = move('Quick', { power: 200, priority: 1 });
    const attacker = side({ moves: [quick, move('Slow', { power: 20 })] });
    const field = { ...freshField(), terrain: 'psychic' as const, terrainTurns: 5 };
    for (const tier of ['basic', 'strong', 'elite'] as const) {
      expect(chooseAiMove(ctx(attacker, side(), { field }), tier)).toBe(1);
    }
  });

  describe('canKo only counts moves the side can actually use', () => {
    const nuke = move('Nuke', { power: 250 });
    const poke = move('Poke', { power: 10 });
    const counter = move('Water', { type: 'water', power: 90, damageClass: 'special' });
    const outmatched = (moves: BattleMove[]) => {
      // Fire lead into a Water foe, with a Water-resisting bench: it should leave unless it KOs.
      const tb = new TeamBattle(
        [mon({ types: ['water'], moves: [counter] })],
        [mon({ types: ['fire'], item: 'choice-scarf', moves }), mon({ types: ['grass'] })],
        'ko',
        { startHpA: [60] },
      );
      return tb;
    };

    it('a Choice lock rules the finisher out', () => {
      const tb = outmatched([poke, nuke]);
      tb.active(1).volatiles.lockedMove = 0;
      expect(tb.chooseAction(1)).toEqual({ type: 'switch', to: 1 });
    });
    it('no PP rules it out', () => {
      const tb = outmatched([nuke, poke]);
      tb.active(1).pp[0] = 0;
      expect(tb.chooseAction(1)).toEqual({ type: 'switch', to: 1 });
    });
    it('a usable finisher keeps it in', () => {
      expect(outmatched([nuke, poke]).chooseAction(1).type).toBe('move');
    });
  });

  describe('elite only knows the player moves it has seen', () => {
    const boost = status('Swords Dance', { target: 'self', boosts: { attack: 2 } });
    const jab = move('Jab', { power: 30 });
    const attacker = () => side({ moves: [boost, jab] });
    const hidden = () =>
      side({ types: ['water'], moves: [move('Secret', { type: 'fighting', power: 250 })] });

    it('ignores an unrevealed coverage finisher', () => {
      expect(chooseAiMove(ctx(attacker(), hidden()), 'elite')).toBe(0);
    });
    it('respects it once it has been used', () => {
      const foe = hidden();
      foe.revealed = [0];
      expect(chooseAiMove(ctx(attacker(), foe), 'elite')).toBe(1);
    });
    it('assumes a plausible STAB attack before that', () => {
      const foe = side({ types: ['fighting'], stats: { attack: 400 }, moves: [splash] });
      expect(chooseAiMove(ctx(attacker(), foe), 'elite')).toBe(1);
    });
    it('the engine records the moves a side has used', () => {
      const tb = new TeamBattle([mon({ moves: [splash, tackle] })], [mon()], 'r');
      expect(tb.active(0).revealed).toBeUndefined();
      tb.takeTurn({ type: 'move', index: 1 }, { type: 'pass' });
      expect(tb.active(0).revealed).toEqual([1]);
    });
  });
});
