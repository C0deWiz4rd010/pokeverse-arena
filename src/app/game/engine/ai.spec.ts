import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../core/utils/rng';
import { chooseAiMove, estimateDamage, type AiContext } from './ai';
import {
  freshField,
  freshVolatiles,
  type Battler,
  type BattleMove,
  type BattleSide,
} from './battle-types';
import { freshStages } from './stat-stages';
import { makeEmber, makeMove } from '../../../testing/battle';

const tackle = makeMove();
const ember = makeEmber();
const quickKo: BattleMove = {
  name: 'Quick KO',
  type: 'normal',
  power: 200,
  accuracy: 100,
  damageClass: 'physical',
  priority: 1,
};
const bigKo: BattleMove = {
  name: 'Big KO',
  type: 'normal',
  power: 200,
  accuracy: 100,
  damageClass: 'physical',
};
const swordsDance: BattleMove = {
  name: 'Swords Dance',
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  boosts: { attack: 2 },
};

const BASE_STATS = {
  hp: 150,
  attack: 120,
  defense: 80,
  'special-attack': 120,
  'special-defense': 80,
  speed: 100,
};

function battler(
  o: Omit<Partial<Battler>, 'stats'> & { stats?: Partial<Battler['stats']> } = {},
): Battler {
  return {
    id: 1,
    name: 'Mon',
    level: 50,
    types: ['normal'],
    moves: [tackle],
    ...o,
    stats: { ...BASE_STATS, ...o.stats },
  };
}

function side(b: Battler, hp = b.stats.hp): BattleSide {
  return {
    battler: b,
    currentHp: hp,
    maxHp: b.stats.hp,
    pp: b.moves.map(() => Infinity),
    status: 'none',
    sleepTurns: 0,
    toxicCounter: 0,
    stages: freshStages(),
    volatiles: freshVolatiles(),
    itemUsed: false,
  };
}

function ctx(attacker: Battler, defender: Battler, defHp?: number): AiContext {
  return {
    attacker: side(attacker),
    defender: side(defender, defHp),
    field: freshField(),
    rng: new SeededRng('ai-test'),
  };
}

describe('chooseAiMove', () => {
  it('basic tier prefers the super-effective move (legacy behaviour)', () => {
    const c = ctx(
      battler({ types: ['fire'], moves: [tackle, ember] }),
      battler({ types: ['grass'] }),
    );
    expect(chooseAiMove(c, 'basic')).toBe(1);
  });

  it('random tier returns a valid move index', () => {
    const c = ctx(battler({ moves: [tackle, ember] }), battler({}));
    const idx = chooseAiMove(c, 'random');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(2);
  });

  it('strong tier takes a guaranteed KO over chip damage', () => {
    const c = ctx(battler({ moves: [tackle, bigKo] }), battler({ stats: { defense: 60 } }), 40);
    expect(chooseAiMove(c, 'strong')).toBe(1);
  });

  it('strong tier prefers a priority finisher when it KOs', () => {
    const c = ctx(battler({ moves: [bigKo, quickKo] }), battler({ stats: { defense: 60 } }), 40);
    expect(chooseAiMove(c, 'strong')).toBe(1); // quickKo has +1 priority
  });

  it('strong tier values setup when it cannot threaten a KO yet', () => {
    // Foe is a huge wall at full HP; chip is futile, so set up instead.
    const c = ctx(
      battler({ moves: [tackle, swordsDance], stats: { attack: 60 } }),
      battler({ stats: { defense: 250, hp: 600 } }),
      600,
    );
    expect(chooseAiMove(c, 'strong')).toBe(1);
  });
});

describe('estimateDamage', () => {
  it('is zero for status moves', () => {
    const c = ctx(battler({ moves: [swordsDance] }), battler({}));
    expect(estimateDamage(swordsDance, c)).toBe(0);
  });

  it('is positive for a connecting attack', () => {
    const c = ctx(battler({ moves: [tackle] }), battler({}));
    expect(estimateDamage(tackle, c)).toBeGreaterThan(0);
  });

  it('is zero into a type immunity, an absorbing ability or an Air Balloon', () => {
    const quake: BattleMove = { ...tackle, name: 'Earthquake', type: 'ground', power: 100 };
    const flame: BattleMove = { ...ember, power: 90 };
    expect(estimateDamage(tackle, ctx(battler(), battler({ types: ['ghost'] })))).toBe(0);
    expect(estimateDamage(quake, ctx(battler(), battler({ ability: 'levitate' })))).toBe(0);
    expect(estimateDamage(quake, ctx(battler(), battler({ item: 'air-balloon' })))).toBe(0);
    expect(estimateDamage(flame, ctx(battler(), battler({ ability: 'flash-fire' })))).toBe(0);
  });

  it('counts the average number of hits of a multi-hit move', () => {
    const single = { ...tackle, power: 25 };
    const multi: BattleMove = { ...single, multiHit: [2, 5] };
    const c = ctx(battler(), battler({ stats: { hp: 900 } }));
    expect(estimateDamage(multi, c)).toBeGreaterThan(estimateDamage(single, c) * 2.5);
  });
});

/* ------------------------------------------------------------ Q5 rules */

const stealthRock: BattleMove = {
  name: 'Stealth Rock',
  type: 'rock',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  target: 'opponent',
  setsHazard: 'stealth-rock',
};
const rainDance: BattleMove = {
  name: 'Rain Dance',
  type: 'water',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  target: 'self',
  setsWeather: 'rain',
};
const thunderWave: BattleMove = {
  name: 'Thunder Wave',
  type: 'electric',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  target: 'opponent',
  inflictStatus: 'paralysis',
};
const protect: BattleMove = {
  name: 'Protect',
  type: 'normal',
  power: 0,
  accuracy: 0,
  damageClass: 'status',
  target: 'self',
  protect: true,
  priority: 4,
};

/** A setting where chip damage is futile (a huge wall), so utility moves would normally win. */
function wallCtx(
  moves: BattleMove[],
  defender: NonNullable<Parameters<typeof battler>[0]> = {},
): AiContext {
  return {
    ...ctx(
      battler({ moves, stats: { attack: 60, 'special-attack': 60 } }),
      battler({ stats: { defense: 250, 'special-defense': 250, hp: 600 }, ...defender }),
      600,
    ),
    attackerIndex: 0,
    defenderBench: 2,
  };
}

describe('chooseAiMove — no-op moves score nothing', () => {
  it('does not use Swords Dance at +6', () => {
    const c = wallCtx([tackle, swordsDance]);
    expect(chooseAiMove(c, 'strong')).toBe(1);
    c.attacker.stages.attack = 6;
    expect(chooseAiMove(c, 'strong')).toBe(0);
  });

  it('does not lay a second Stealth Rock, nor any against a foe without a bench', () => {
    const c = wallCtx([tackle, stealthRock]);
    expect(chooseAiMove(c, 'strong')).toBe(1);
    c.field.hazards[1]['stealth-rock'] = 1;
    expect(chooseAiMove(c, 'strong')).toBe(0);
    expect(chooseAiMove({ ...wallCtx([tackle, stealthRock]), defenderBench: 0 }, 'strong')).toBe(0);
  });

  it('does not summon a weather that is already up', () => {
    const c = wallCtx([tackle, rainDance]);
    expect(chooseAiMove(c, 'strong')).toBe(1);
    c.field.weather = 'rain';
    expect(chooseAiMove(c, 'strong')).toBe(0);
  });

  it('values Swords Dance only with physical attacks to boost', () => {
    const special: BattleMove = { ...tackle, damageClass: 'special' };
    expect(chooseAiMove(wallCtx([special, swordsDance]), 'strong')).toBe(0);
  });

  it('does not boost the foe (Swagger-style moves)', () => {
    const swagger: BattleMove = { ...swordsDance, name: 'Swagger', target: 'opponent' };
    expect(chooseAiMove(wallCtx([tackle, swagger]), 'strong')).toBe(0);
  });
});

describe('chooseAiMove — immunities and Taunt', () => {
  it('does not attack into Levitate or Flash Fire', () => {
    const quake: BattleMove = { ...tackle, name: 'Earthquake', type: 'ground', power: 100 };
    const flame: BattleMove = { ...ember, name: 'Flamethrower', power: 90 };
    expect(
      chooseAiMove(
        ctx(battler({ moves: [quake, tackle] }), battler({ ability: 'levitate' })),
        'strong',
      ),
    ).toBe(1);
    expect(
      chooseAiMove(
        ctx(battler({ moves: [flame, tackle] }), battler({ ability: 'flash-fire' })),
        'basic',
      ),
    ).toBe(1);
  });

  it('gives impossible status moves no value', () => {
    expect(chooseAiMove(wallCtx([tackle, thunderWave]), 'strong')).toBe(1);
    expect(chooseAiMove(wallCtx([tackle, thunderWave], { types: ['ground'] }), 'strong')).toBe(0);
    expect(chooseAiMove(wallCtx([tackle, thunderWave], { types: ['electric'] }), 'strong')).toBe(0);
    expect(chooseAiMove(wallCtx([tackle, thunderWave], { ability: 'volt-absorb' }), 'strong')).toBe(
      0,
    );
    expect(chooseAiMove(wallCtx([tackle, thunderWave], { ability: 'limber' }), 'strong')).toBe(0);
    const paralysed = wallCtx([tackle, thunderWave]);
    paralysed.defender.status = 'paralysis';
    expect(chooseAiMove(paralysed, 'strong')).toBe(0);
    const behindSub = wallCtx([tackle, thunderWave]);
    behindSub.defender.volatiles.substitute = 50;
    expect(chooseAiMove(behindSub, 'strong')).toBe(0);
  });

  it('never picks a status move while Taunted or holding an Assault Vest', () => {
    const taunted = wallCtx([swordsDance, tackle]);
    taunted.attacker.volatiles.taunt = 2;
    for (const tier of ['random', 'strong', 'elite'] as const) {
      expect(chooseAiMove(taunted, tier)).toBe(1);
    }
    const vest = wallCtx([swordsDance, tackle]);
    vest.attacker.battler.item = 'assault-vest';
    expect(chooseAiMove(vest, 'strong')).toBe(1);
  });

  it('returns Struggle (-1) for a Pokémon without moves', () => {
    expect(chooseAiMove(ctx(battler({ moves: [] }), battler()), 'strong')).toBe(-1);
  });
});

describe('chooseAiMove — accuracy, recharge, recoil and self-KO', () => {
  const wall = (moves: BattleMove[]) => ctx(battler({ moves }), battler({ stats: { hp: 900 } }));

  it('prefers a reliable attack over a stronger but inaccurate one', () => {
    const focusBlast: BattleMove = { ...tackle, name: 'Focus Blast', power: 120, accuracy: 50 };
    const solid: BattleMove = { ...tackle, name: 'Solid', power: 90 };
    expect(chooseAiMove(wall([focusBlast, solid]), 'strong')).toBe(1);
  });

  it('discounts recharge and charge turns', () => {
    const beam: BattleMove = { ...tackle, name: 'Hyper Beam', power: 150, recharge: true };
    const solar: BattleMove = { ...tackle, name: 'Solar Beam', power: 120, charge: {} };
    const solid: BattleMove = { ...tackle, name: 'Solid', power: 100 };
    expect(chooseAiMove(wall([beam, solid]), 'strong')).toBe(1);
    expect(chooseAiMove(wall([solar, solid]), 'strong')).toBe(1);
  });

  it('weighs recoil and keeps Explosion for a last-ditch KO', () => {
    const braveBird: BattleMove = { ...tackle, name: 'Brave Bird', power: 100, recoil: 0.5 };
    const solid: BattleMove = { ...tackle, name: 'Solid', power: 95 };
    expect(chooseAiMove(wall([braveBird, solid]), 'strong')).toBe(1);
    const boom: BattleMove = { ...tackle, name: 'Explosion', power: 250, selfKo: true };
    expect(chooseAiMove(wall([boom, tackle]), 'strong')).toBe(1);
    const lastStand = ctx(battler({ moves: [boom, tackle] }), battler({ stats: { defense: 40 } }));
    lastStand.attacker.currentHp = 20;
    expect(chooseAiMove(lastStand, 'strong')).toBe(0);
  });
});

describe('chooseAiMove — elite lookahead', () => {
  const nuke: BattleMove = { ...tackle, name: 'Nuke', power: 250 };

  it('does not set up into a KO, but sets up when the foe is harmless', () => {
    const threatened = wallCtx([tackle, swordsDance], {
      moves: [nuke],
      stats: { attack: 250, speed: 200, defense: 250, hp: 600 },
    });
    expect(chooseAiMove(threatened, 'strong')).toBe(1);
    expect(chooseAiMove(threatened, 'elite')).toBe(0);
    const safe = wallCtx([tackle, swordsDance], { moves: [{ ...tackle, power: 5 }] });
    expect(chooseAiMove(safe, 'elite')).toBe(1);
  });

  it('protects when a faster foe would KO it first', () => {
    const c = ctx(
      battler({ moves: [tackle, protect], stats: { speed: 50 } }),
      battler({ moves: [nuke], stats: { attack: 250, speed: 200, hp: 900 } }),
    );
    expect(chooseAiMove(c, 'strong')).toBe(0);
    expect(chooseAiMove(c, 'elite')).toBe(1);
  });

  it('values a KO that lands before the foe acts', () => {
    const c = ctx(
      battler({ moves: [tackle, bigKo], stats: { speed: 200 } }),
      battler({ stats: { defense: 60 } }),
      40,
    );
    expect(chooseAiMove(c, 'elite')).toBe(1);
  });
});

describe('estimateDamage — power from Speed', () => {
  // Attack 120 against Defense 80 at the 0.9 roll with STAB.
  const gyro: BattleMove = { ...tackle, name: 'Gyro Ball', power: 60, powerFn: 'gyro-ball' };

  it('sees the paralysis of the user', () => {
    const c = ctx(battler(), battler());
    expect(estimateDamage(gyro, c)).toBe(25); // power 26: 19, 17, x1.5
    c.attacker.status = 'paralysis';
    expect(estimateDamage(gyro, c)).toBe(46); // power 51: 35, 31, x1.5
  });

  it("sees Tailwind on the foe's side", () => {
    const c: AiContext = { ...ctx(battler(), battler()), attackerIndex: 1 };
    c.field.tailwind[0] = 3;
    expect(estimateDamage(gyro, c)).toBe(46);
  });
});
