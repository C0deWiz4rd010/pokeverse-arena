import { describe, expect, it } from 'vitest';
import { Battle } from './battle';
import { STRUGGLE } from './battle-core';
import type { Battler, BattleEvent, BattleMove } from './battle-types';
import { freshHazards, resolveSwitchInHazards } from './hazards';
import { hitChance } from './move-checks';
import { TeamBattle, type TeamAction } from './team-battle';

/** Focused specs for the Q4 engine fixes (one block per mechanic). */

const hit = (o: Partial<BattleMove> = {}): BattleMove => ({
  name: 'Hit',
  type: 'normal',
  power: 60,
  accuracy: 0,
  damageClass: 'physical',
  ...o,
});

const status = (name: string, o: Partial<BattleMove> = {}): BattleMove => ({
  name,
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  ...o,
});

/** A harmless filler that never fails within six uses (so "But it failed!" stays meaningful). */
const wait = status('Growth', { target: 'self', boosts: { 'special-attack': 1 } });

function mon(o: Partial<Battler> = {}): Battler {
  return {
    id: 1,
    name: 'Mon',
    level: 50,
    types: ['normal'],
    stats: {
      hp: 400,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    },
    moves: [hit()],
    ...o,
  };
}

/** Always the faster / slower side, whatever other stats are overridden. */
const fast = (o: Partial<Battler> = {}) =>
  mon({ ...o, stats: { ...mon().stats, ...o.stats, speed: 200 } });
const slow = (o: Partial<Battler> = {}) =>
  mon({ ...o, stats: { ...mon().stats, ...o.stats, speed: 10 } });

const texts = (events: BattleEvent[]) =>
  events.map((e) => ('text' in e ? e.text : '')).filter((t) => t);
const has = (events: BattleEvent[], part: string) => texts(events).some((t) => t.includes(part));
const damages = (events: BattleEvent[], side: 0 | 1) =>
  events.filter(
    (e): e is Extract<BattleEvent, { kind: 'damage' }> => e.kind === 'damage' && e.side === side,
  );
const damageTo = (events: BattleEvent[], side: 0 | 1) =>
  damages(events, side).reduce((n, e) => n + e.amount, 0);
const mv = (index: number, extra: Partial<Extract<TeamAction, { type: 'move' }>> = {}) =>
  ({ type: 'move', index, ...extra }) as const;

describe('immune hits do not connect', () => {
  it('a contact move into a Ghost triggers no Rocky Helmet and logs one no-effect line', () => {
    const multi = hit({ flags: { contact: true }, multiHit: [3, 3] });
    const b = new Battle(
      fast({ moves: [multi] }),
      slow({ types: ['ghost'], item: 'rocky-helmet', moves: [wait] }),
      1,
    );
    const events = b.takeTurn(0, 0);
    expect(b.player.currentHp).toBe(400);
    expect(damages(events, 1)).toHaveLength(1);
    expect(damages(events, 1)[0]).toMatchObject({ amount: 0, effectiveness: 0 });
  });

  it('an Electric move into a Ground type keeps its Air Balloon', () => {
    const b = new Battle(
      fast({ moves: [hit({ type: 'electric' })] }),
      slow({ types: ['ground'], item: 'air-balloon', moves: [wait] }),
      1,
    );
    b.takeTurn(0, 0);
    expect(b.opponent.itemUsed).toBe(false);
  });

  it('Volt Switch into a Ground type does not switch the user out', () => {
    const volt = hit({ name: 'Volt Switch', type: 'electric', pivot: true });
    const tb = new TeamBattle(
      [fast({ name: 'Lead', moves: [volt] }), mon({ name: 'Bench' })],
      [slow({ types: ['ground'], moves: [wait] })],
      1,
    );
    tb.takeTurn(mv(0, { pivotTo: 'auto' }), mv(0));
    expect(tb.active(0).battler.name).toBe('Lead');
    expect(tb.mustSwitch(0)).toBe(false);
  });

  it('a Substitute is not "hit" by an immune move', () => {
    const sub = status('Substitute', { substitute: true, target: 'self' });
    const b = new Battle(slow({ moves: [hit()] }), fast({ types: ['ghost'], moves: [sub] }), 1);
    const events = b.takeTurn(0, 0);
    expect(has(events, 'substitute took the hit')).toBe(false);
    expect(b.opponent.volatiles.substitute).toBe(100);
  });
});

describe('sleep lasts 1–3 lost turns', () => {
  it('the sleeper loses exactly the rolled number of turns, then wakes and acts', () => {
    const spore = status('Spore', { inflictStatus: 'sleep', target: 'opponent' });
    const seen = new Set<number>();
    for (let seed = 1; seed <= 20; seed++) {
      // The foe is faster, so the turn it is put to sleep does not count.
      const b = new Battle(slow({ moves: [spore, wait] }), fast({ moves: [hit()] }), seed);
      b.takeTurn(0, 0);
      const rolled = b.opponent.sleepTurns;
      expect(rolled).toBeGreaterThanOrEqual(1);
      expect(rolled).toBeLessThanOrEqual(3);
      seen.add(rolled);
      let lost = 0;
      for (let t = 0; t < 5; t++) {
        const events = b.takeTurn(1, 0);
        if (events.some((e) => e.kind === 'move' && e.side === 1)) break;
        lost++;
      }
      expect(lost).toBe(rolled);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe('Explosion', () => {
  const boom = hit({ name: 'Explosion', power: 250, selfKo: true });

  it('the user faints after the blast and loses the duel when the foe survives', () => {
    const b = new Battle(fast({ moves: [boom] }), slow({ stats: { ...mon().stats, hp: 2000 } }), 1);
    const events = b.takeTurn(0, 0);
    expect(b.player.currentHp).toBe(0);
    expect(b.state.finished).toBe(true);
    expect(b.state.winner).toBe(1);
    expect(events.some((e) => e.kind === 'faint' && e.side === 0)).toBe(true);
  });

  it('the user faints even when the foe protects', () => {
    const protect = status('Protect', { protect: true, priority: 4, target: 'self' });
    const b = new Battle(fast({ moves: [boom] }), slow({ moves: [protect] }), 1);
    b.takeTurn(0, 0);
    expect(b.player.currentHp).toBe(0);
    expect(b.opponent.currentHp).toBe(400);
  });

  it('in a party battle the self-KO is logged and a replacement is owed', () => {
    const tb = new TeamBattle(
      [fast({ name: 'Bomb', moves: [boom] }), mon({ name: 'Next' })],
      [slow({ stats: { ...mon().stats, hp: 2000 }, moves: [wait] })],
      1,
    );
    const events = tb.takeTurn(mv(0), mv(0));
    expect(events.some((e) => e.kind === 'faint' && e.side === 0 && e.name === 'Bomb')).toBe(true);
    expect(tb.mustSwitch(0)).toBe(true);
  });
});

describe("the user's own stat changes", () => {
  const draco = hit({
    name: 'Draco Meteor',
    type: 'dragon',
    damageClass: 'special',
    power: 130,
    selfEffect: { chance: 100, boosts: { 'special-attack': -2 } },
  });
  const closeCombat = hit({
    name: 'Close Combat',
    type: 'fighting',
    power: 120,
    selfEffect: { chance: 100, boosts: { defense: -1, 'special-defense': -1 } },
  });

  it('a drawback still applies on a KO', () => {
    const b = new Battle(fast({ moves: [draco] }), slow({ stats: { ...mon().stats, hp: 10 } }), 1);
    b.takeTurn(0, 0);
    expect(b.state.winner).toBe(0);
    expect(b.player.stages['special-attack']).toBe(-2);
  });

  it('a drawback still applies when the hit lands on a Substitute', () => {
    const sub = status('Substitute', { substitute: true, target: 'self' });
    const b = new Battle(slow({ moves: [closeCombat] }), fast({ moves: [sub] }), 1);
    b.takeTurn(0, 0);
    expect(b.player.stages.defense).toBe(-1);
  });

  it('Sheer Force keeps Close Combat drops and does not boost it', () => {
    const foe = () => slow({ stats: { ...mon().stats, hp: 2000 }, moves: [wait] });
    const forced = new Battle(fast({ ability: 'sheer-force', moves: [closeCombat] }), foe(), 7);
    const plain = new Battle(fast({ moves: [closeCombat] }), foe(), 7);
    const a = damageTo(forced.takeTurn(0, 0), 1);
    const p = damageTo(plain.takeTurn(0, 0), 1);
    expect(a).toBe(p);
    expect(forced.player.stages.defense).toBe(-1);
  });

  it('Sheer Force only waives Life Orb recoil for moves with a real secondary', () => {
    const foe = () => slow({ stats: { ...mon().stats, hp: 2000 }, moves: [wait] });
    const plainMove = new Battle(
      fast({ ability: 'sheer-force', item: 'life-orb', moves: [hit()] }),
      foe(),
      1,
    );
    plainMove.takeTurn(0, 0);
    expect(plainMove.player.currentHp).toBe(360);
    const rider = hit({ secondary: { chance: 30, flinch: true } });
    const withRider = new Battle(
      fast({ ability: 'sheer-force', item: 'life-orb', moves: [rider] }),
      foe(),
      1,
    );
    withRider.takeTurn(0, 0);
    expect(withRider.player.currentHp).toBe(400);
  });
});

describe('entry hazards', () => {
  it('a hazard KO on a forced switch-in logs the faint and ends the match', () => {
    const tb = new TeamBattle(
      [slow({ name: 'Lead' }), mon({ name: 'Fire', types: ['fire'] })],
      [fast({ moves: [hit({ power: 250 })], stats: { ...mon().stats, attack: 300 } })],
      1,
      { startHpA: [1, 5] },
    );
    tb.state.field.hazards[0] = { ...freshHazards(), 'stealth-rock': 1 };
    tb.takeTurn(mv(0), mv(0));
    expect(tb.mustSwitch(0)).toBe(true);
    const events = tb.forceSwitch(0, 1);
    expect(events.some((e) => e.kind === 'faint' && e.name === 'Fire')).toBe(true);
    expect(events.some((e) => e.kind === 'end' && e.winner === 1)).toBe(true);
    expect(tb.state.finished).toBe(true);
  });

  it('Levitate and Air Balloon float over Spikes and Toxic Spikes even with Stealth Rock up', () => {
    const all = { 'stealth-rock': 1, spikes: 3, 'toxic-spikes': 2 };
    const floating = resolveSwitchInHazards(all, 'Mon', ['normal'], 160, false);
    expect(floating.damage).toBe(20); // Stealth Rock only
    expect(floating.status).toBe('none');
    for (const bench of [mon({ ability: 'levitate' }), mon({ item: 'air-balloon' })]) {
      const tb = new TeamBattle([fast({ moves: [wait] }), bench], [slow({ moves: [wait] })], 1);
      tb.state.field.hazards[0] = { ...all };
      tb.takeTurn({ type: 'switch', to: 1 }, mv(0));
      expect(tb.active(0).currentHp).toBe(400 - 50); // 1/8 from Stealth Rock
      expect(tb.active(0).status).toBe('none');
    }
  });

  it('Stealth Rock follows the Inverse Cup chart', () => {
    const rock = { ...freshHazards(), 'stealth-rock': 1 };
    expect(resolveSwitchInHazards(rock, 'Mon', ['fire'], 160).damage).toBe(40);
    expect(resolveSwitchInHazards(rock, 'Mon', ['fire'], 160, true, { inverse: true }).damage).toBe(
      10,
    );
  });
});

describe('pivot moves switch right after the hit', () => {
  const uturn = hit({ name: 'U-turn', type: 'bug', pivot: true });
  const party = () =>
    new TeamBattle(
      [fast({ name: 'Lead', moves: [uturn] }), mon({ name: 'Bench' }), mon({ name: 'Third' })],
      [slow({ name: 'Foe', moves: [hit({ power: 80 })] })],
      1,
    );

  it('the replacement takes the slower foe’s hit, the pivoting Pokémon does not', () => {
    const tb = party();
    const events = tb.takeTurn(mv(0, { pivotTo: 2 }), mv(0));
    const switchAt = events.findIndex((e) => e.kind === 'switch' && e.name === 'Third');
    const foeHitAt = events.findIndex((e) => e.kind === 'damage' && e.side === 0);
    expect(switchAt).toBeGreaterThan(-1);
    expect(foeHitAt).toBeGreaterThan(switchAt);
    expect(tb.active(0).battler.name).toBe('Third');
    expect(tb.state.parties[0][0]!.currentHp).toBe(400);
    expect(tb.active(0).currentHp).toBeLessThan(400);
    expect(tb.mustSwitch(0)).toBe(false);
  });

  it("'auto' lets the AI pick the replacement; the CPU always pivots that way", () => {
    expect(party().chooseAction(0)).toMatchObject({ type: 'move', index: 0, pivotTo: 'auto' });
    const tb = party();
    tb.takeTurn(mv(0, { pivotTo: 'auto' }), mv(0));
    expect(tb.active(0).battler.name).not.toBe('Lead');
  });

  it('without a target the switch is still owed after the turn (interactive UIs)', () => {
    const tb = party();
    tb.takeTurn(mv(0), mv(0));
    expect(tb.active(0).battler.name).toBe('Lead');
    expect(tb.mustSwitch(0)).toBe(true);
  });
});

describe('berries react at once', () => {
  it('a Lum Berry cures a fresh sleep before the holder’s own move that turn', () => {
    const spore = status('Spore', { inflictStatus: 'sleep', target: 'opponent' });
    const b = new Battle(fast({ moves: [spore] }), slow({ item: 'lum-berry' }), 1);
    const events = b.takeTurn(0, 0);
    expect(has(events, 'Lum Berry cured its status')).toBe(true);
    expect(events.some((e) => e.kind === 'move' && e.side === 1)).toBe(true);
    expect(b.opponent.status).toBe('none');
  });

  it('a Sitrus Berry heals between the hits of a multi-hit move', () => {
    const doubleHit = hit({ name: 'Double Hit', power: 40, multiHit: [2, 2] });
    const b = new Battle(
      fast({ moves: [doubleHit] }),
      slow({ item: 'sitrus-berry', moves: [wait] }),
      1,
    );
    b.opponent.currentHp = 220;
    const events = b.takeTurn(0, 0);
    const kinds = events
      .filter((e) => (e.kind === 'damage' && e.side === 1) || e.kind === 'heal')
      .map((e) => e.kind);
    expect(kinds).toEqual(['damage', 'heal', 'damage']);
    expect(b.opponent.itemUsed).toBe(true);
  });
});

describe('status moves', () => {
  const thunderWave = status('Thunder Wave', {
    type: 'electric',
    inflictStatus: 'paralysis',
    target: 'opponent',
  });

  it('Thunder Wave does not affect Ground types, and says so', () => {
    const b = new Battle(
      fast({ moves: [thunderWave] }),
      slow({ types: ['ground'], moves: [wait] }),
      1,
    );
    const events = b.takeTurn(0, 0);
    expect(b.opponent.status).toBe('none');
    expect(has(events, "It doesn't affect")).toBe(true);
  });

  it('powder moves do not affect Grass types', () => {
    const spore = status('Spore', {
      type: 'grass',
      inflictStatus: 'sleep',
      target: 'opponent',
      flags: { powder: true },
    });
    const b = new Battle(fast({ moves: [spore] }), slow({ types: ['grass'], moves: [wait] }), 1);
    b.takeTurn(0, 0);
    expect(b.opponent.status).toBe('none');
  });

  it('Volt Absorb soaks up Thunder Wave and Will-O-Wisp lights Flash Fire', () => {
    const volt = new Battle(
      fast({ moves: [thunderWave] }),
      slow({ ability: 'volt-absorb', moves: [wait] }),
      1,
    );
    volt.takeTurn(0, 0);
    expect(volt.opponent.status).toBe('none');
    const wisp = status('Will-O-Wisp', { type: 'fire', inflictStatus: 'burn', target: 'opponent' });
    const fire = new Battle(
      fast({ moves: [wisp] }),
      slow({ ability: 'flash-fire', moves: [wait] }),
      1,
    );
    fire.takeTurn(0, 0);
    expect(fire.opponent.status).toBe('none');
    expect(fire.opponent.volatiles.flashFire).toBe(true);
  });

  it('accuracy and evasion stages apply to status moves', () => {
    const wave = { ...thunderWave, accuracy: 90 };
    const attacker = new Battle(mon(), mon(), 1).player;
    const defender = new Battle(mon(), mon(), 1).opponent;
    expect(hitChance(wave, attacker, defender)).toBe(90);
    defender.stages.evasion = 6;
    expect(hitChance(wave, attacker, defender)).toBe(30);
    let misses = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const b = new Battle(fast({ moves: [wave] }), slow({ moves: [wait] }), seed);
      b.opponent.stages.evasion = 6;
      if (b.takeTurn(0, 0).some((e) => e.kind === 'miss')) misses++;
    }
    expect(misses).toBeGreaterThan(15);
  });

  it('a Prankster-boosted status move fails against a Dark type', () => {
    const b = new Battle(
      slow({ ability: 'prankster', moves: [thunderWave] }),
      fast({ types: ['dark'], moves: [wait] }),
      1,
    );
    b.takeTurn(0, 0);
    expect(b.opponent.status).toBe('none');
  });

  it('logs "But it failed!" instead of echoing the move slug', () => {
    const dance = status('swords-dance', { boosts: { attack: 2 }, target: 'self' });
    const b = new Battle(fast({ moves: [dance] }), slow({ moves: [wait] }), 1);
    b.player.stages.attack = 6;
    const events = b.takeTurn(0, 0);
    expect(has(events, 'But it failed!')).toBe(true);
    expect(has(events, 'used swords-dance')).toBe(false);
    const rain = status('Rain Dance', { setsWeather: 'rain', target: 'self' });
    const wet = new Battle(fast({ moves: [rain] }), slow({ moves: [wait] }), 1);
    wet.takeTurn(0, 0);
    expect(has(wet.takeTurn(0, 0), 'But it failed!')).toBe(true);
    const rock = status('Stealth Rock', { type: 'rock', setsHazard: 'stealth-rock' });
    const rocks = new Battle(fast({ moves: [rock] }), slow({ moves: [wait] }), 1);
    rocks.takeTurn(0, 0);
    expect(has(rocks.takeTurn(0, 0), 'But it failed!')).toBe(true);
  });

  it('Rest puts the user to sleep for two turns and heals it fully', () => {
    const rest = status('Rest', { healing: 1, selfStatus: 'sleep', target: 'self' });
    const b = new Battle(fast({ moves: [rest, wait] }), slow({ moves: [wait] }), 1);
    b.player.currentHp = 100;
    b.player.status = 'burn';
    b.takeTurn(0, 0);
    expect(b.player.currentHp).toBe(400);
    expect(b.player.status).toBe('sleep');
    expect(b.player.sleepTurns).toBe(2);
    expect(b.opponent.status).toBe('none');
    expect(has(b.takeTurn(0, 0), 'But it failed!')).toBe(false); // asleep, it cannot even try
    const full = new Battle(fast({ moves: [rest] }), slow({ moves: [wait] }), 1);
    expect(has(full.takeTurn(0, 0), 'But it failed!')).toBe(true);
  });
});

describe('Struggle', () => {
  it('is typeless, hits Ghosts and costs a quarter of the max HP', () => {
    const b = new Battle(
      fast({ moves: [hit({ name: 'Once', pp: 1 })] }),
      slow({ types: ['ghost'], moves: [wait] }),
      1,
    );
    b.takeTurn(0, 0);
    expect(b.mustStruggle(0)).toBe(true);
    const events = b.takeTurn(0, 0);
    expect(events.some((e) => e.kind === 'move' && e.move === 'Struggle')).toBe(true);
    expect(damageTo(events, 1)).toBeGreaterThan(0);
    expect(400 - b.player.currentHp).toBe(100);
  });

  it('a Pokémon without any move struggles instead of crashing', () => {
    const b = new Battle(fast({ moves: [] }), slow({ moves: [wait] }), 1);
    expect(b.mustStruggle(0)).toBe(true);
    const events = b.takeTurn(0, 0);
    expect(events.some((e) => e.kind === 'move' && e.move === STRUGGLE.name)).toBe(true);
  });
});

describe('held items do what they say', () => {
  it('orbs respect type immunities and Misty Terrain', () => {
    const fireOrb = new Battle(
      fast({ types: ['fire'], item: 'flame-orb', moves: [wait] }),
      slow({ moves: [wait] }),
      1,
    );
    fireOrb.takeTurn(0, 0);
    expect(fireOrb.player.status).toBe('none');
    const steel = new Battle(
      fast({ types: ['steel'], item: 'toxic-orb', moves: [wait] }),
      slow({ moves: [wait] }),
      1,
    );
    steel.takeTurn(0, 0);
    expect(steel.player.status).toBe('none');
    const misty = new Battle(
      fast({ item: 'flame-orb', moves: [wait] }),
      slow({ moves: [wait] }),
      1,
    );
    misty.state.field.terrain = 'misty';
    misty.state.field.terrainTurns = 5;
    misty.takeTurn(0, 0);
    expect(misty.player.status).toBe('none');
    const normal = new Battle(
      fast({ item: 'flame-orb', moves: [wait] }),
      slow({ moves: [wait] }),
      1,
    );
    normal.takeTurn(0, 0);
    expect(normal.player.status).toBe('burn');
  });

  it('Black Sludge hurts a full-HP non-Poison holder and heals a Poison type', () => {
    const b = new Battle(fast({ item: 'black-sludge', moves: [wait] }), slow({ moves: [wait] }), 1);
    b.takeTurn(0, 0);
    expect(b.player.currentHp).toBe(350);
    const poison = new Battle(
      fast({ types: ['poison'], item: 'black-sludge', moves: [wait] }),
      slow({ moves: [wait] }),
      1,
    );
    poison.player.currentHp = 300;
    poison.takeTurn(0, 0);
    expect(poison.player.currentHp).toBe(325);
  });

  it('Eviolite only boosts a Pokémon that can still evolve', () => {
    const run = (canEvolve: boolean | undefined) => {
      const b = new Battle(
        fast({ moves: [hit({ power: 80 })] }),
        slow({ item: 'eviolite', canEvolve, moves: [wait] }),
        3,
      );
      return damageTo(b.takeTurn(0, 0), 1);
    };
    expect(run(true)).toBeLessThan(run(false));
    expect(run(undefined)).toBe(run(false));
  });

  it('Assault Vest blocks status moves', () => {
    const dance = status('Swords Dance', { boosts: { attack: 2 }, target: 'self' });
    const b = new Battle(
      // With an attack in the set the status pick is refused (only status moves means Struggle).
      fast({ item: 'assault-vest', moves: [dance, hit()] }),
      slow({ moves: [wait] }),
      1,
    );
    const events = b.takeTurn(0, 0);
    expect(b.player.stages.attack).toBe(0);
    expect(has(events, 'Assault Vest')).toBe(true);
  });
});

describe('entry abilities and fields', () => {
  it('Intimidate after a double KO waits for the foe’s replacement', () => {
    const tb = new TeamBattle(
      [mon({ name: 'A1' }), mon({ name: 'A2' })],
      [mon({ name: 'B1' }), mon({ name: 'Scary', ability: 'intimidate' })],
      1,
    );
    tb.state.parties[0][0]!.currentHp = 0;
    tb.state.parties[1][0]!.currentHp = 0;
    const cpu = tb.forceSwitch(1, 1);
    expect(has(cpu, 'Intimidate')).toBe(false);
    const player = tb.forceSwitch(0, 1);
    expect(has(player, 'Intimidate')).toBe(true);
    expect(tb.active(0).stages.attack).toBe(-1);
  });

  it('a gym’s permanent weather returns after a timed weather runs out', () => {
    const tb = new TeamBattle(
      [fast({ ability: 'drought', moves: [wait] })],
      [slow({ moves: [wait] })],
      1,
      { field: { weather: 'rain' } },
    );
    tb.takeTurn(mv(0), mv(0));
    expect(tb.state.field.weather).toBe('sun');
    for (let t = 0; t < 4; t++) tb.takeTurn(mv(0), mv(0));
    expect(tb.state.field.weather).toBe('rain');
    expect(tb.state.field.weatherTurns).toBeGreaterThan(100);
  });
});

describe('minor mechanics', () => {
  it('the badly-poisoned counter restarts on switch-out', () => {
    const tb = new TeamBattle(
      [fast({ name: 'Lead', moves: [wait] }), mon({ name: 'Bench' })],
      [slow({ moves: [wait] })],
      1,
      { startStatusA: ['toxic'] },
    );
    tb.takeTurn(mv(0), mv(0));
    tb.takeTurn(mv(0), mv(0));
    expect(tb.state.parties[0][0]!.toxicCounter).toBe(2);
    tb.takeTurn({ type: 'switch', to: 1 }, mv(0));
    expect(tb.state.parties[0][0]!.toxicCounter).toBe(0);
  });

  it('Speed Boost skips the turn its holder switched in', () => {
    const tb = new TeamBattle(
      [
        fast({ name: 'Lead', moves: [wait] }),
        mon({ name: 'Boost', ability: 'speed-boost', moves: [wait] }),
      ],
      [slow({ moves: [wait] })],
      1,
    );
    tb.takeTurn({ type: 'switch', to: 1 }, mv(0));
    expect(tb.active(0).stages.speed).toBe(0);
    tb.takeTurn(mv(0), mv(0));
    expect(tb.active(0).stages.speed).toBe(1);
  });

  it('a Speed tie in the residual / entry order is a seeded coin flip, not always side 0', () => {
    const weathers = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) {
      const b = new Battle(
        mon({ ability: 'drought', moves: [wait] }),
        mon({ ability: 'drizzle', moves: [wait] }),
        seed,
      );
      b.takeTurn(0, 0);
      weathers.add(b.state.field.weather);
    }
    expect(weathers).toEqual(new Set(['sun', 'rain']));
  });

  it('Leech Seed only heals what the target actually lost', () => {
    const seed = status('Leech Seed', { type: 'grass', leechSeed: true, target: 'opponent' });
    const b = new Battle(fast({ moves: [seed] }), slow({ moves: [wait] }), 1);
    b.player.currentHp = 100;
    b.opponent.currentHp = 5;
    b.takeTurn(0, 0);
    expect(b.opponent.currentHp).toBe(0);
    expect(b.player.currentHp).toBe(105);
  });
});
