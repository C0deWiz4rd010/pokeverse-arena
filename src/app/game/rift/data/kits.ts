/**
 * Who plays in Rift Hunter: the 18 Pokémon you can choose, the foes of each zone and the bosses.
 *
 * `tools/gen-rift-data.mjs` loads this file with plain Node to look up base stats and moves, so it
 * may import nothing but types. Run the generator after every change here; it fails when a Pokémon
 * cannot learn a move, and `kits.spec.ts` fails when it was not run.
 *
 * Rules for a kit, checked by `kits.spec.ts` unless another file is named:
 * - All four moves fit together in one main game, so it is a set the Pokémon can really have.
 * - Attack 1 is a damaging move of its own type with power 35–60. It repeats while the button is
 *   held, so it never moves you (no dash) and never leaves something lying around (no patch).
 * - Attacks 2–4 are ordered from the shortest cooldown to the longest.
 * - Every boss takes at least neutral damage from one of the moves.
 * - On paper no kit falls far behind the others (`balance.spec.ts`).
 *
 * Moves whose price the simulation does not know (charging, recharging, own stats dropping) are
 * left out: here they would be nothing but strong.
 */
import type { PokemonType } from '../../../core/utils/type-chart';
import type { ArchetypeId, BossId, MoveShape } from '../types';

export type KitMove = readonly [slug: string, shape: MoveShape];

export interface KitDef {
  /** National dex number. */
  readonly species: number;
  readonly slug: string;
  /** Playable from the start; the others are unlocked. */
  readonly free: boolean;
  readonly moves: readonly [KitMove, KitMove, KitMove, KitMove];
}

export interface FoeDef {
  readonly species: number;
  readonly slug: string;
  readonly kind: ArchetypeId;
  /** 0 Blossom Meadow, 1 Crystal Cave, 2 Starfall Crater. */
  readonly zone: 0 | 1 | 2;
  /** Type of its attack where that is not its first type. */
  readonly attack?: PokemonType;
}

export interface BossDef {
  readonly species: number;
  readonly slug: BossId;
  readonly zone: 0 | 1 | 2;
}

const kit = (species: number, slug: string, ...moves: KitDef['moves']): KitDef => ({
  species,
  slug,
  free: false,
  moves,
});
const freeKit = (...args: Parameters<typeof kit>): KitDef => ({ ...kit(...args), free: true });

/** One for each of the 18 types, by first type. */
export const KITS: readonly KitDef[] = [
  // Free from the start.
  freeKit(
    25,
    'pikachu',
    ['electroweb', 'fan'],
    ['brick-break', 'dash'],
    ['thunderbolt', 'shot'],
    ['play-rough', 'cone'],
  ),
  // No Giga Drain and no Grass as attack 1, although both suit it: every Grass hit heals, HP are
  // carried from room to room, and with either of them it won back more than zone 1 can take.
  freeKit(
    1,
    'bulbasaur',
    ['acid-spray', 'fan'],
    ['knock-off', 'dash'],
    ['seed-bomb', 'patch'],
    ['sludge-bomb', 'blast'],
  ),
  freeKit(
    4,
    'charmander',
    ['ember', 'cone'],
    ['flame-charge', 'dash'],
    ['dragon-pulse', 'lane'],
    ['fire-blast', 'blast'],
  ),
  freeKit(
    7,
    'squirtle',
    ['water-pulse', 'lane'],
    ['aqua-jet', 'dash'],
    ['icy-wind', 'fan'],
    ['hydro-pump', 'blast'],
  ),
  freeKit(
    133,
    'eevee',
    ['swift', 'fan'],
    ['quick-attack', 'dash'],
    ['bite', 'cone'],
    ['hyper-voice', 'ring'],
  ),
  // Force Palm flies, as a wave: as a cone it kept Lucario within reach of everybody, and it fell
  // behind the other five.
  freeKit(
    448,
    'lucario',
    ['force-palm', 'shot'],
    ['extreme-speed', 'dash'],
    ['aura-sphere', 'shot'],
    ['dragon-pulse', 'lane'],
  ),
  // Unlocked later.
  kit(
    473,
    'mamoswine',
    ['ice-shard', 'fan'],
    ['icicle-spear', 'blast'],
    ['earthquake', 'ring'],
    ['double-edge', 'dash'],
  ),
  kit(
    169,
    'crobat',
    ['poison-fang', 'cone'],
    ['sludge-bomb', 'patch'],
    ['heat-wave', 'fan'],
    ['brave-bird', 'dash'],
  ),
  kit(
    105,
    'marowak',
    ['bulldoze', 'ring'],
    ['rock-slide', 'blast'],
    ['bonemerang', 'lane'],
    ['double-edge', 'dash'],
  ),
  kit(
    823,
    'corviknight',
    ['pluck', 'cone'],
    ['steel-wing', 'ring'],
    ['body-press', 'blast'],
    ['brave-bird', 'dash'],
  ),
  kit(
    150,
    'mewtwo',
    ['confusion', 'shot'],
    ['aura-sphere', 'blast'],
    ['ice-beam', 'lane'],
    ['psystrike', 'ring'],
  ),
  kit(
    212,
    'scizor',
    ['fury-cutter', 'fan'],
    ['bullet-punch', 'dash'],
    ['night-slash', 'cone'],
    ['x-scissor', 'lane'],
  ),
  kit(
    248,
    'tyranitar',
    ['smack-down', 'blast'],
    ['crunch', 'cone'],
    ['earthquake', 'ring'],
    ['stone-edge', 'lane'],
  ),
  // Its own Ghost moves are too strong for attack 1 or use its weak Attack stat, so Poison starts.
  kit(
    94,
    'gengar',
    ['acid-spray', 'cone'],
    ['hypnosis', 'patch'],
    ['shadow-ball', 'lane'],
    ['dazzling-gleam', 'ring'],
  ),
  kit(
    149,
    'dragonite',
    ['twister', 'lane'],
    ['fire-punch', 'cone'],
    ['dragon-rush', 'dash'],
    ['hurricane', 'blast'],
  ),
  kit(
    359,
    'absol',
    ['bite', 'cone'],
    ['sucker-punch', 'dash'],
    ['psycho-cut', 'fan'],
    ['play-rough', 'ring'],
  ),
  kit(
    376,
    'metagross',
    ['metal-claw', 'cone'],
    ['bulldoze', 'ring'],
    ['zen-headbutt', 'dash'],
    ['meteor-mash', 'blast'],
  ),
  kit(
    35,
    'clefairy',
    ['disarming-voice', 'ring'],
    ['draining-kiss', 'shot'],
    ['flamethrower', 'cone'],
    ['moonblast', 'blast'],
  ),
];

const foe = (
  zone: FoeDef['zone'],
  kind: ArchetypeId,
  species: number,
  slug: string,
  attack?: PokemonType,
): FoeDef => ({ species, slug, kind, zone, ...(attack && { attack }) });

/**
 * Each zone has every archetype that may appear there (contract, section 5). In zone 1 the two
 * species of a kind attack with different types: with nothing but Grass shooters one starter would
 * lose three times as many HP as another, before anybody has played well or badly.
 */
export const FOES: readonly FoeDef[] = [
  foe(0, 'swarmer', 10, 'caterpie'),
  foe(0, 'swarmer', 187, 'hoppip'),
  foe(0, 'runner', 19, 'rattata'),
  foe(0, 'runner', 84, 'doduo', 'flying'),
  foe(0, 'shooter', 60, 'poliwag'),
  foe(0, 'shooter', 37, 'vulpix'),

  foe(1, 'swarmer', 41, 'zubat'),
  foe(1, 'swarmer', 595, 'joltik'),
  foe(1, 'runner', 111, 'rhyhorn'),
  foe(1, 'shooter', 302, 'sableye'),
  foe(1, 'thrower', 74, 'geodude'),
  foe(1, 'guard', 703, 'carbink'),
  foe(1, 'guard', 436, 'bronzor'),

  foe(2, 'swarmer', 173, 'cleffa'),
  foe(2, 'swarmer', 355, 'duskull'),
  foe(2, 'runner', 228, 'houndour'),
  foe(2, 'shooter', 337, 'lunatone'),
  foe(2, 'thrower', 605, 'elgyem'),
  foe(2, 'guard', 375, 'metang'),
  foe(2, 'caller', 36, 'clefable'),
];

export const BOSSES: readonly BossDef[] = [
  { species: 143, slug: 'snorlax', zone: 0 },
  { species: 208, slug: 'steelix', zone: 1 },
  { species: 487, slug: 'giratina', zone: 2 },
];
