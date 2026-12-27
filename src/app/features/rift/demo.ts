/**
 * Rooms to try things out in: the real ones of one zone with a build from the address, and a
 * crowded one to measure. Only `demo-course.ts` and specs need it, so it is not in the page's chunk.
 */
import { BOON_IDS } from '../../game/rift/boons';
import { TICK_RATE, idiv } from '../../game/rift/fixed';
import { speciesIn } from '../../game/rift/foes';
import { ITEM_CAP, ITEM_IDS } from '../../game/rift/items';
import { heroFromKit, kitOf } from '../../game/rift/kit';
import { NO_HELP } from '../../game/rift/help';
import { foldMods } from '../../game/rift/mods';
import { roomSpec } from '../../game/rift/rooms';
import type { Assist, BoonId, Build, HeroSpec, RoomSpec } from '../../game/rift/types';
import {
  FOE_CAP,
  KIND,
  addFoe,
  createWorld,
  outcome,
  tileCentre,
  type World,
} from '../../game/rift/world';
import type { Course } from './course';

type Zone = RoomSpec['zone'];

/** `#` wall, `@` start. No dead ends, or the foes would get stuck in them. */
const ROOM = [
  '#################',
  '#...............#',
  '#...............#',
  '#...##.....##...#',
  '#...............#',
  '#...............#',
  '#.......#.......#',
  '#...............#',
  '#.......@.......#',
  '#...............#',
  '#.......#.......#',
  '#...............#',
  '#...............#',
  '#...##.....##...#',
  '#...............#',
  '#...............#',
  '#################',
];

const HERO = 25;
/** One species per kind of foe, and the boss of each zone. */
const FOES: readonly (readonly [kind: number, species: number])[] = [
  [KIND.swarmer, 10],
  [KIND.runner, 19],
  [KIND.shooter, 60],
  [KIND.thrower, 41],
  [KIND.guard, 74],
  [KIND.caller, 36],
];
const BOSSES: readonly (readonly [kind: number, species: number])[] = [
  [KIND.snorlax, 143],
  [KIND.steelix, 208],
  [KIND.giratina, 487],
];
const FOE_HP = 60;

/** Everybody on the stage of this zone, for the picture to load. */
export function demoSpecies(zone: Zone, hero = HERO): number[] {
  return [hero, ...FOES.map(([, species]) => species), BOSSES[zone]![1]];
}

/**
 * A build to try out, from the address: ids with commas between them. The same boon twice is one
 * at ★2, as in a run. Unknown ids and items beyond the fourth are left out.
 */
export function demoBuild(boons = '', items = ''): Build {
  const wanted = boons.split(',');
  const count = (id: BoonId): number => wanted.filter((one) => one === id).length;
  const held = new Set(items.split(','));
  return {
    boons: BOON_IDS.filter((id) => count(id) > 0).map((id) => ({
      id,
      rank: count(id) > 1 ? 2 : 1,
    })),
    items: ITEM_IDS.filter((id) => held.has(id)).slice(0, ITEM_CAP),
  };
}

/** One of the 18 Pokémon with its real stats and attacks; Pikachu for everybody else. */
export function demoHero(species = HERO, build = demoBuild(), assist = NO_HELP): HeroSpec {
  const kit = kitOf(species) ?? kitOf(HERO)!;
  const mods = foldMods({
    build,
    perks: { hp: 0, rerolls: 0, sparks: 0, items: [] },
    assist,
    risk: 0,
  });
  return heroFromKit(kit, mods, idiv(kit.stats.hp * mods.hpPct, 100), false);
}

function stage(zone: Zone): RoomSpec {
  const w = ROOM[0]!.length;
  const tiles = ROOM.join('');
  const start = tiles.indexOf('@');
  return {
    room: 0,
    zone,
    kind: 'fight',
    w,
    h: ROOM.length,
    solid: Uint8Array.from(tiles, (sign) => (sign === '#' ? 1 : 0)),
    spawn: [start % w, Math.floor(start / w)],
    holes: [],
    waves: [],
    risk: 0,
    warnPct: 100,
  };
}

/**
 * A stage: `foes` of all kinds spread over the free tiles, from a full crowd on with the boss as the
 * last one. They walk but do not attack.
 */
export function demoWorld(zone: Zone, foes: number, hero = demoHero()): World {
  const count = Math.min(foes, FOE_CAP);
  const boss = count > FOES.length * 4;
  return populate(createWorld(stage(zone), hero, 'demo'), count, boss);
}

/** The rooms of a zone in turn. */
const KINDS = ['fight', 'elite', 'fight', 'elite', 'boss'] as const;
const ROOMS_PER_ZONE = 5;
/** So long the sign over a cleared room can be seen before the next one opens. */
const LOOK_BACK = 1.25 * TICK_RATE;

/** Plays the real rooms of a zone one after the other, always with full HP and without an end. */
export class DemoRun implements Course {
  readonly resting = false;
  private rooms = 0;
  private left = LOOK_BACK;
  private down = false;

  constructor(
    readonly zone: Zone,
    private readonly heroWith: (help: Assist) => HeroSpec = () => demoHero(),
    private readonly help: () => Assist = () => NO_HELP,
  ) {}

  get kit(): HeroSpec {
    return this.heroWith(NO_HELP);
  }

  /** Everybody who can appear in it, for the picture to load. */
  get species(): number[] {
    return [...new Set([this.kit.species, ...speciesIn(this.zone), BOSSES[this.zone]![1]])];
  }

  next(): World {
    const n = this.rooms % KINDS.length;
    // Every lap is another run, with other walls and foes.
    const seed = `demo ${idiv(this.rooms, KINDS.length)}`;
    const help = this.help();
    this.rooms++;
    this.left = LOOK_BACK;
    this.down = false;
    const room = this.zone * ROOMS_PER_ZONE + n;
    return createWorld(
      roomSpec({ room, kind: KINDS[n]!, risk: 0, warnPct: help.warnPct }, seed),
      this.heroWith(help),
      seed,
    );
  }

  /** After every tick, also when the room stands still because it is over. */
  ticked(w: World): void {
    const now = outcome(w);
    if (now === 'cleared') this.left--;
    this.down = now === 'down';
  }

  /** Whether it is time for the next room. */
  get over(): boolean {
    return this.down || this.left <= 0;
  }

  /** Nothing is kept: every room begins with full HP. */
  leave(): void {}
}

function populate(w: World, count: number, withBoss: boolean): World {
  const { room } = w;
  const [startX, startY] = room.spawn;
  const free = [...room.solid.keys()].filter((tile) => {
    const x = tile % room.w;
    const y = Math.floor(tile / room.w);
    return room.solid[tile] === 0 && Math.max(Math.abs(x - startX), Math.abs(y - startY)) > 3;
  });
  for (let n = 0; n < count; n++) {
    const boss = withBoss && n === count - 1;
    const [kind, species] = boss ? BOSSES[room.zone]! : FOES[n % FOES.length]!;
    const tile = free[Math.floor((n * free.length) / count)]!;
    // The boss is wider than a gap between wall and tile, so it gets the free space in the middle.
    const [x, y] = boss ? [startX + 4, startY] : [tile % room.w, Math.floor(tile / room.w)];
    addFoe(w, kind, species, tileCentre(x), tileCentre(y), FOE_HP);
  }
  return w;
}
