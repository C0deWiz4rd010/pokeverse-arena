import { describe, expect, it } from 'vitest';
import type { MoveDto } from '../../core/dto/pokeapi.dto';
import { convertMove, isUsefulStatusMove } from './move-convert';

const named = (name: string) => ({ name, url: '' });

function move(
  over: Partial<Omit<MoveDto, 'type' | 'meta'>> & {
    name: string;
    type?: string;
    cls?: string;
    meta?: Partial<NonNullable<MoveDto['meta']>>;
  },
): MoveDto {
  const { type = 'normal', cls = 'status', meta, ...rest } = over;
  return {
    id: 1,
    accuracy: 100,
    power: null,
    pp: 20,
    priority: 0,
    type: named(type),
    damage_class: named(cls),
    effect_chance: null,
    effect_entries: [],
    flavor_text_entries: [],
    meta: {
      ailment: named('none'),
      ailment_chance: 0,
      crit_rate: 0,
      drain: 0,
      flinch_chance: 0,
      healing: 0,
      max_hits: null,
      min_hits: null,
      stat_chance: 0,
      ...meta,
    },
    ...rest,
  } as MoveDto;
}

describe('convertMove — status moves', () => {
  it('keeps the status class instead of turning it into a physical move', () => {
    const m = convertMove(
      move({
        name: 'growl',
        stat_changes: [{ change: -1, stat: named('attack') }],
        target: named('all-opponents'),
      }),
    );
    expect(m.damageClass).toBe('status');
    expect(m.power).toBe(0);
  });

  it('maps stat drops on the opponent and boosts on the user', () => {
    const growl = convertMove(
      move({
        name: 'growl',
        stat_changes: [{ change: -1, stat: named('attack') }],
        target: named('all-opponents'),
      }),
    );
    expect(growl.boosts).toEqual({ attack: -1 });
    expect(growl.target).toBe('opponent');
    const swords = convertMove(
      move({
        name: 'swords-dance',
        stat_changes: [{ change: 2, stat: named('attack') }],
        target: named('user'),
      }),
    );
    expect(swords.boosts).toEqual({ attack: 2 });
    expect(swords.target).toBe('self');
  });

  it('guarantees the ailment of a status move even when ailment_chance is 0', () => {
    const m = convertMove(
      move({
        name: 'thunder-wave',
        type: 'electric',
        meta: { ailment: named('paralysis'), ailment_chance: 0 },
      }),
    );
    expect(m.inflictStatus).toBe('paralysis');
  });

  it('maps recovery, weather, terrain and hazards', () => {
    expect(convertMove(move({ name: 'recover', meta: { healing: 50 } })).healing).toBe(0.5);
    expect(convertMove(move({ name: 'rain-dance', type: 'water' })).setsWeather).toBe('rain');
    expect(convertMove(move({ name: 'grassy-terrain', type: 'grass' })).setsTerrain).toBe('grassy');
    expect(convertMove(move({ name: 'stealth-rock', type: 'rock' })).setsHazard).toBe(
      'stealth-rock',
    );
  });

  it('flags only moves the engine can actually use as useful', () => {
    expect(isUsefulStatusMove(convertMove(move({ name: 'recover', meta: { healing: 50 } })))).toBe(
      true,
    );
    expect(isUsefulStatusMove(convertMove(move({ name: 'splash' })))).toBe(false);
  });
});

describe('convertMove — damaging moves', () => {
  const dmg = (
    name: string,
    extra: Partial<Omit<MoveDto, 'type' | 'meta'>> = {},
    meta: Partial<NonNullable<MoveDto['meta']>> = {},
  ) => convertMove(move({ name, cls: 'physical', power: 80, meta, ...extra }));

  it('treats a missing accuracy as never-miss (0)', () => {
    expect(dmg('aerial-ace', { accuracy: null }).accuracy).toBe(0);
  });

  it('only physical moves make contact, minus the known exceptions', () => {
    expect(dmg('tackle').flags?.contact).toBe(true);
    expect(dmg('earthquake').flags?.contact).toBeUndefined();
    expect(
      convertMove(move({ name: 'psychic', cls: 'special', power: 90 })).flags?.contact,
    ).toBeUndefined();
  });

  it('tags punch, bite and sound moves', () => {
    expect(dmg('thunder-punch').flags?.punch).toBe(true);
    expect(dmg('crunch').flags?.bite).toBe(true);
    expect(convertMove(move({ name: 'hyper-voice', cls: 'special', power: 90 })).flags?.sound).toBe(
      true,
    );
  });

  it('turns an ailment rider into a secondary only when it has a chance', () => {
    expect(dmg('ember', {}, { ailment: named('burn'), ailment_chance: 10 }).secondary).toEqual({
      chance: 10,
      status: 'burn',
    });
    expect(
      dmg('plain', {}, { ailment: named('burn'), ailment_chance: 0 }).secondary,
    ).toBeUndefined();
  });

  it('puts stat riders on the right side', () => {
    const psychic = dmg(
      'psychic',
      { stat_changes: [{ change: -1, stat: named('special-defense') }] },
      { stat_chance: 10 },
    );
    expect(psychic.secondary).toMatchObject({
      chance: 10,
      boosts: { 'special-defense': -1 },
      boostTarget: 'opponent',
    });
    const cc = dmg('close-combat', { stat_changes: [{ change: -1, stat: named('defense') }] });
    expect(cc.secondary).toBeUndefined();
    expect(cc.selfEffect).toEqual({ chance: 100, boosts: { defense: -1 } });
  });

  it('reads self stat changes from the meta category instead of a hand list', () => {
    // PokéAPI sends meta.category; the DTO type does not list it.
    const withCategory = (name: string) =>
      ({ stat_chance: 100, category: named(name) }) as Partial<NonNullable<MoveDto['meta']>>;
    const aquaStep = dmg(
      'some-new-dance-move',
      { stat_changes: [{ change: 1, stat: named('speed') }] },
      withCategory('damage+raise'),
    );
    expect(aquaStep.selfEffect).toEqual({ chance: 100, boosts: { speed: 1 } });
    expect(aquaStep.secondary).toBeUndefined();
    const lowerFoe = dmg(
      'mud-shot',
      { stat_changes: [{ change: -1, stat: named('speed') }] },
      withCategory('damage+lower'),
    );
    expect(lowerFoe.selfEffect).toBeUndefined();
    expect(lowerFoe.secondary).toMatchObject({ boosts: { speed: -1 }, boostTarget: 'opponent' });
  });

  it('keeps the override list for moves the API files differently (Ice Hammer)', () => {
    const hammer = dmg('ice-hammer', { stat_changes: [{ change: -1, stat: named('speed') }] });
    expect(hammer.selfEffect).toEqual({ chance: 100, boosts: { speed: -1 } });
  });

  it('marks Explosion-type moves as self-KO and powder moves as powder', () => {
    expect(dmg('explosion', { power: 250 }).selfKo).toBe(true);
    expect(dmg('self-destruct', { power: 200 }).selfKo).toBe(true);
    expect(dmg('tackle').selfKo).toBeUndefined();
    const spore = convertMove(
      move({ name: 'spore', type: 'grass', meta: { ailment: named('sleep') } }),
    );
    expect(spore.flags?.powder).toBe(true);
    expect(spore.inflictStatus).toBe('sleep');
  });

  it('turns Toxic and Poison Fang into bad poison', () => {
    const toxic = convertMove(
      move({ name: 'toxic', type: 'poison', meta: { ailment: named('poison') } }),
    );
    expect(toxic.inflictStatus).toBe('toxic');
    const fang = dmg('poison-fang', {}, { ailment: named('poison'), ailment_chance: 50 });
    expect(fang.secondary).toEqual({ chance: 50, status: 'toxic' });
    const sting = dmg('poison-sting', {}, { ailment: named('poison'), ailment_chance: 30 });
    expect(sting.secondary).toEqual({ chance: 30, status: 'poison' });
  });

  it('makes Rest put the user (not the foe) to sleep with a full heal', () => {
    const rest = convertMove(
      move({ name: 'rest', type: 'psychic', meta: { ailment: named('sleep'), healing: 100 } }),
    );
    expect(rest).toMatchObject({ healing: 1, selfStatus: 'sleep', target: 'self' });
    expect(rest.inflictStatus).toBeUndefined();
  });

  it('supports variable-power and one-hit-KO moves instead of dropping them', () => {
    const lowKick = dmg('low-kick', { power: null });
    expect(lowKick).toMatchObject({ powerFn: 'target-weight', power: 60, damageClass: 'physical' });
    const eruption = convertMove(
      move({ name: 'eruption', cls: 'special', power: 150, type: 'fire' }),
    );
    expect(eruption).toMatchObject({ powerFn: 'high-hp', power: 150 });
    const fissure = dmg('fissure', { power: null, accuracy: 30 });
    expect(fissure).toMatchObject({ ohko: true, damageClass: 'physical', accuracy: 30 });
    expect(fissure.power).toBeGreaterThan(0);
  });

  it('maps drain, recoil, multi-hit, crit and flinch', () => {
    expect(dmg('giga-drain', {}, { drain: 50 }).drain).toBe(0.5);
    expect(dmg('double-edge', {}, { drain: -33 }).recoil).toBeCloseTo(0.33);
    expect(dmg('fury-swipes', {}, { min_hits: 2, max_hits: 5 }).multiHit).toEqual([2, 5]);
    expect(dmg('slash', {}, { crit_rate: 1 }).critStage).toBe(1);
    expect(dmg('bite', {}, { flinch_chance: 30 }).secondary).toEqual({ chance: 30, flinch: true });
  });
});

describe('converted moves inside a battle', () => {
  it('a converted Thunder Wave paralyses the target', async () => {
    const { Battle } = await import('./battle');
    const wave = convertMove(
      move({
        name: 'thunder-wave',
        type: 'electric',
        meta: { ailment: named('paralysis'), ailment_chance: 0 },
      }),
    );
    wave.accuracy = 0;
    const stats = {
      hp: 300,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 100,
    };
    const tap = {
      name: 'tap',
      type: 'normal' as const,
      power: 5,
      accuracy: 100,
      damageClass: 'physical' as const,
    };
    const a = {
      id: 1,
      name: 'A',
      level: 50,
      types: ['electric' as const],
      stats: { ...stats, speed: 300 },
      moves: [wave],
    };
    const b = {
      id: 2,
      name: 'B',
      level: 50,
      types: ['normal' as const],
      stats: { ...stats, speed: 1 },
      moves: [tap],
    };
    const battle = new Battle(a, b, 'wave');
    battle.takeTurn(0);
    expect(battle.opponent.status).toBe('paralysis');
  });

  it('Magic Guard holders take no recoil', async () => {
    const { Battle } = await import('./battle');
    const stats = {
      hp: 300,
      attack: 300,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 300,
    };
    const edge = {
      name: 'double-edge',
      type: 'normal' as const,
      power: 120,
      accuracy: 0,
      damageClass: 'physical' as const,
      recoil: 0.33,
    };
    const tap = {
      name: 'splash',
      type: 'normal' as const,
      power: 0,
      accuracy: 0,
      damageClass: 'status' as const,
    };
    const a = {
      id: 1,
      name: 'A',
      level: 50,
      types: ['normal' as const],
      stats,
      moves: [edge],
      ability: 'magic-guard' as const,
    };
    const b = {
      id: 2,
      name: 'B',
      level: 50,
      types: ['normal' as const],
      stats: { ...stats, speed: 1 },
      moves: [tap],
    };
    const battle = new Battle(a, b, 'guard');
    const before = battle.player.currentHp;
    battle.takeTurn(0);
    expect(battle.opponent.currentHp).toBeLessThan(battle.opponent.maxHp); // the hit landed
    expect(battle.player.currentHp).toBe(before); // …and cost the user nothing
  });
});

describe('convertMove — field, volatile and special-damage moves', () => {
  it('maps screens, Tailwind, Trick Room and Substitute onto the user', () => {
    expect(convertMove(move({ name: 'reflect', target: named('users-field') })).setsScreen).toBe(
      'reflect',
    );
    expect(
      convertMove(move({ name: 'aurora-veil', target: named('users-field') })).setsScreen,
    ).toBe('aurora-veil');
    expect(convertMove(move({ name: 'tailwind' })).setsTailwind).toBe(true);
    expect(convertMove(move({ name: 'trick-room' })).setsTrickRoom).toBe(true);
    const sub = convertMove(move({ name: 'substitute' }));
    expect(sub.substitute).toBe(true);
    expect(sub.target).toBe('self');
  });

  it('maps Taunt, Encore, Leech Seed and Protect', () => {
    expect(convertMove(move({ name: 'taunt' })).taunt).toBe(true);
    expect(convertMove(move({ name: 'encore' })).encore).toBe(true);
    expect(convertMove(move({ name: 'leech-seed' })).leechSeed).toBe(true);
    const protect = convertMove(move({ name: 'protect', priority: 4 }));
    expect(protect.protect).toBe(true);
    expect(protect.priority).toBe(4);
    expect(isUsefulStatusMove(protect)).toBe(true);
  });

  it('turns a confusion ailment into a status move and a secondary effect', () => {
    const ray = convertMove(move({ name: 'confuse-ray', meta: { ailment: named('confusion') } }));
    expect(ray.inflictConfusion).toBe(true);
    expect(isUsefulStatusMove(ray)).toBe(true);
    const psybeam = convertMove(
      move({
        name: 'psybeam',
        cls: 'special',
        power: 65,
        type: 'psychic',
        meta: { ailment: named('confusion'), ailment_chance: 10 },
      }),
    );
    expect(psybeam.secondary).toMatchObject({ chance: 10, confusion: true });
  });

  it('gives fixed- and fraction-damage moves a placeholder power so they count as attacks', () => {
    const toss = convertMove(move({ name: 'seismic-toss', cls: 'physical', type: 'fighting' }));
    expect(toss.fixedDamage).toBe('level');
    expect(toss.damageClass).toBe('physical');
    expect(toss.power).toBeGreaterThan(0);
    expect(convertMove(move({ name: 'super-fang', cls: 'physical' })).fractionDamage).toBe(0.5);
    expect(convertMove(move({ name: 'dragon-rage', cls: 'special' })).fixedDamage).toBe(40);
  });

  it('flags Knock Off, recharge, two-turn and pivot moves', () => {
    expect(convertMove(move({ name: 'knock-off', cls: 'physical', power: 65 })).knockOff).toBe(
      true,
    );
    expect(convertMove(move({ name: 'hyper-beam', cls: 'special', power: 150 })).recharge).toBe(
      true,
    );
    expect(
      convertMove(move({ name: 'solar-beam', cls: 'special', power: 120 })).charge?.skipWeather,
    ).toBe('sun');
    expect(convertMove(move({ name: 'u-turn', cls: 'physical', power: 70 })).pivot).toBe(true);
  });

  it('treats Hail as Snow (Gen 9)', () => {
    expect(convertMove(move({ name: 'hail' })).setsWeather).toBe('snow');
    expect(convertMove(move({ name: 'snowscape' })).setsWeather).toBe('snow');
  });
});
