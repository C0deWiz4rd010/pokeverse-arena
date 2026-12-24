/**
 * Recorded runs of the Rift Hunter simulation: a room and a Pokémon made of constants, scripts that
 * press buttons, and the player for what they pressed. The expected hashes are in
 * `src/app/game/rift/replay.hashes.json`, the test beside it compares them. Everybody who plays the
 * same inputs must get the same hashes: every browser and every frame rate. So nothing in here
 * needs the test runner or Node.
 *
 * An intended change of the simulation records them anew, no source edit needed:
 *
 *   PowerShell: $env:GOLDEN_UPDATE='1'; npx ng test --no-watch --include "src/app/game/rift/replay.spec.ts"; Remove-Item Env:GOLDEN_UPDATE
 *   bash:       GOLDEN_UPDATE=1 npx ng test --no-watch --include 'src/app/game/rift/replay.spec.ts'
 *
 * Commit the JSON with the change and say why the runs changed. The constants below are not those
 * of the game, so that tuning the game leaves the recordings alone.
 */
import { SeededRng } from '../app/core/utils/rng';
import { encodeInput, type InputLog } from '../app/game/rift/input';
import type { HeroSpec, Mods, RiftMove, RoomSpec } from '../app/game/rift/types';
import {
  KIND,
  addFoe,
  createWorld,
  hashWorld,
  stepWorld,
  tileCentre,
  type World,
} from '../app/game/rift/world';

/* ------------------------------------------------------------- room and hero */

/** `#` wall, `@` start, `o` a hole where foes appear. */
const ROOM = [
  '#################',
  '#o.............o#',
  '#..##.......##..#',
  '#..#.........#..#',
  '#...............#',
  '#......#.#......#',
  '#...............#',
  '#.......@....#.##',
  '#...............#',
  '#......#.#......#',
  '#............#..#',
  '#..#........#...#',
  '#..##...........#',
  '#o.............o#',
  '#################',
];

/** A room drawn with characters; without `@` you start in the middle. */
export function roomFrom(rows: readonly string[], over: Partial<RoomSpec> = {}): RoomSpec {
  const w = rows[0]!.length;
  const h = rows.length;
  const tiles = rows.join('');
  const find = (sign: string) =>
    [...tiles].flatMap((t, i) => (t === sign ? [[i % w, Math.floor(i / w)] as const] : []));
  return {
    room: 0,
    zone: 0,
    kind: 'fight',
    w,
    h,
    solid: Uint8Array.from(tiles, (t) => (t === '#' ? 1 : 0)),
    spawn: find('@')[0] ?? [w >> 1, h >> 1],
    holes: find('o'),
    waves: [],
    risk: 0,
    warnPct: 100,
    ...over,
  };
}

export const fixtureRoom = (): RoomSpec => roomFrom(ROOM);

/** A room with nothing but its outer wall. */
export function emptyRoom(w: number, h: number): RoomSpec {
  const edge = '#'.repeat(w);
  const row = `#${'.'.repeat(w - 2)}#`;
  return roomFrom([edge, ...Array.from({ length: h - 2 }, () => row), edge]);
}

const NO_MODS: Mods = {
  boons: {},
  sets: {},
  items: [],
  hpPct: 100,
  damagePct: 100,
  cooldownPct: 100,
  areaPct: 100,
  takenPct: 100,
  healPct: 100,
  critPct: 100,
};

const move = (slug: string, over: Partial<RiftMove> = {}): RiftMove => ({
  slug,
  type: 'normal',
  special: false,
  power: 40,
  shape: 'cone',
  cooldown: 30,
  windup: 4,
  homing: false,
  drain: 0,
  recoil: 0,
  ...over,
});

export function fixtureHero(over: Partial<HeroSpec> = {}): HeroSpec {
  return {
    species: 1,
    types: ['normal'],
    stats: {
      hp: 160,
      attack: 100,
      defense: 100,
      'special-attack': 100,
      'special-defense': 100,
      speed: 105,
    },
    moves: [
      move('one'),
      move('two', { shape: 'shot', power: 60, cooldown: 150 }),
      move('three', { shape: 'blast', power: 80, cooldown: 210 }),
      move('four', { shape: 'ring', power: 100, cooldown: 270 }),
    ],
    mods: NO_MODS,
    hp: 160,
    revived: false,
    ...over,
  };
}

/** Fills the world with `count` foes on free tiles, row by row from the top; five small, one guard. */
export function crowd(w: World, count: number): void {
  const { room } = w;
  const free = [...room.solid.keys()].filter((tile) => room.solid[tile] === 0);
  for (let n = 0; n < count; n++) {
    const tile = free[Math.floor((n * free.length) / count)]!;
    const kind = n % 6 === 5 ? KIND.guard : KIND.swarmer;
    addFoe(w, kind, 1, tileCentre(tile % room.w), tileCentre(Math.floor(tile / room.w)), 60);
  }
}

/* ------------------------------------------------------------ record and play */

/** Collects one input per tick; equal ones in a row become one entry. */
export class InputRecorder {
  private readonly entries: [input: number, ticks: number][] = [];

  add(input: number, ticks = 1): this {
    const last = this.entries.at(-1);
    if (last?.[0] === input) last[1] += ticks;
    else this.entries.push([input, ticks]);
    return this;
  }

  get log(): InputLog {
    return this.entries.map(([input, ticks]) => [input, ticks] as const);
  }
}

/** Gives the world every input of the log; `after` is called after each tick. */
export function playLog(w: World, log: InputLog, after?: (w: World) => void): void {
  for (const [input, ticks] of log) {
    for (let t = 0; t < ticks; t++) {
      stepWorld(w, input);
      after?.(w);
    }
  }
}

export const walking = (angle: number, dodge = false): number =>
  encodeInput({ angle: angle & 255, moving: true, dodge, attacks: 0 });
export const STANDING = 0;
/** Dodge pressed without a direction. */
export const DODGING = encodeInput({ angle: 0, moving: false, dodge: true, attacks: 0 });

/** Somebody who runs about, changes direction every few ticks and dodges now and then. */
export function randomLog(seed: string, ticks: number): InputLog {
  const rng = new SeededRng(seed);
  const recorder = new InputRecorder();
  for (let left = ticks; left > 0; ) {
    const hold = Math.min(left, rng.int(1, 40));
    const angle = rng.int(0, 255);
    const dodge = rng.chance(0.4);
    recorder.add(rng.chance(0.85) ? walking(angle, dodge) : dodge ? DODGING : STANDING, hold);
    left -= hold;
  }
  return recorder.log;
}

/* ---------------------------------------------------------------- the replays */

export interface Replay {
  readonly name: string;
  readonly foes: number;
  readonly log: InputLog;
}

/** Against flat walls, around corners and through a gap, in all directions and at odd angles. */
function wallsLog(): InputLog {
  const recorder = new InputRecorder();
  for (let angle = 0; angle < 256; angle += 16) recorder.add(walking(angle), 70);
  for (let angle = 5; angle < 1024; angle += 37) recorder.add(walking(angle), 45);
  recorder.add(STANDING, 30);
  return recorder.log;
}

/** Dodges in all directions, on the spot, too early and with the button held down. */
function dodgeLog(): InputLog {
  const recorder = new InputRecorder();
  for (let angle = 0; angle < 256; angle += 24) {
    recorder.add(walking(angle), 20).add(walking(angle, true), 3).add(walking(angle), 24);
    // 47 ticks after the last start: too early by less than the buffer.
    recorder.add(walking(angle + 90, true), 2).add(walking(angle + 90), 40);
  }
  return recorder.add(DODGING, 90).add(STANDING, 5).add(DODGING, 60).log;
}

/** The first two have no foes and no attacks, so they outlast every later step of the simulation. */
export const REPLAYS: readonly Replay[] = [
  { name: 'walls and corners', foes: 0, log: wallsLog() },
  { name: 'dodges', foes: 0, log: dodgeLog() },
  { name: 'a crowd', foes: 40, log: randomLog('a crowd', 1800) },
];

export interface Recording {
  /** Number of ticks and the hash of the last state. */
  readonly hash: string;
  /** Four hex digits every {@link MARK_TICKS} ticks, to find where a run goes another way. */
  readonly marks: string;
}

export interface ReplayFile {
  readonly note: string;
  readonly runs: Readonly<Record<string, Recording>>;
}

export const MARK_TICKS = 60;
const MARK_DIGITS = 4;

/** Plays a replay from the start. */
export function record(replay: Replay): Recording {
  const w = createWorld(fixtureRoom(), fixtureHero(), 'replay');
  crowd(w, replay.foes);
  let ticks = 0;
  let marks = '';
  playLog(w, replay.log, () => {
    if (++ticks % MARK_TICKS === 0) marks += hashWorld(w).slice(0, MARK_DIGITS);
  });
  return { hash: `${ticks}:${hashWorld(w)}`, marks };
}

/** In words, where two recordings part. */
export function firstDifference(before: Recording | undefined, now: Recording): string {
  if (!before) return 'never recorded';
  for (let at = 0; at < now.marks.length; at += MARK_DIGITS) {
    if (before.marks.slice(at, at + MARK_DIGITS) === now.marks.slice(at, at + MARK_DIGITS))
      continue;
    const mark = at / MARK_DIGITS;
    return `goes another way between ticks ${mark * MARK_TICKS} and ${(mark + 1) * MARK_TICKS}`;
  }
  return 'differs only at the very end';
}
