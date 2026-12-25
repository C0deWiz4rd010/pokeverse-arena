/**
 * What a boon, a set or an item is worth: the same 40 fights with and without it.
 *
 * Two numbers per fight, both per tick:
 * - **dealt**: HP the foes lost.
 * - **lost**: the part of your maximum HP that went, so more maximum HP counts like less damage.
 *   Healing, shields and getting up again count as damage not taken, because only what is left at
 *   the end is looked at. Whoever goes down gets up again for the measurement, otherwise a strong
 *   gift would be measured in longer and harder fights than a weak one.
 *
 * The **effect** of a gift is the larger one of "deals so many percent more" and "loses so many
 * percent less".
 *
 * **The acceptance** (contract, section 13, D-5) is read in one way for everything:
 * - **Boons at ★1 and items: 3 to 30 percent**, with every bot that the kind of boon asks for. Who
 *   that is follows from what a boon does, never from what came out ({@link playersOf}).
 * - **Sets: at most 60 percent with each of the three bots.** What counts is the whole build, all four
 *   boons at ★1 with both sets, against nothing. The simple bot never dodges, so with it alone one
 *   boon of the four would do nothing.
 * - ★2 and a set without its boons are only shown.
 *
 * What misses this is written down as missed (contract, section 6) and not measured in another way.
 *
 * Ten Pokémon play four rooms each, one after the other. Getting up again with four Grass boons
 * works once in these four and not once per fight. A run has twelve rooms with foes, so there it is
 * worth up to three times less than here.
 *
 * Whoever is hardly ever hit loses so little that a few HP are many percent: the good bot loses
 * about 17 percent of its HP per fight, the simple one 140. Healing looks large with it.
 *
 * One round of 40 fights cannot show 3 percent: every little thing changes who is hit when. So the
 * tool plays many rounds and says how sure the result is. `tools/rift-sim.mjs --gifts` bundles this
 * file, so nothing in here needs the test runner or Node.
 */
import { BOON_IDS, FAMILIES, familyOf, partOf } from '../app/game/rift/boons';
import { TILE } from '../app/game/rift/fixed';
import { HOLDING } from '../app/game/rift/gifts';
import { decodeInput, encodeInput } from '../app/game/rift/input';
import { ITEM_IDS } from '../app/game/rift/items';
import { heroFromKit, kitOf } from '../app/game/rift/kit';
import { NO_MODS } from '../app/game/rift/mods';
import { roomSpec } from '../app/game/rift/rooms';
import type { BoonId, FamilyId, Mods } from '../app/game/rift/types';
import { FOE_CAP, H, createWorld, stepWorld, type World } from '../app/game/rift/world';
import { createBot, type Bot, type BotId } from './rift-bot';
import { modsOf } from './rift-build';

export const FIGHTS = 40;
/** One of zone 1, two of zone 2, where most of a run is decided, and one of zone 3. */
const ROOMS = [2, 6, 8, 12] as const;
/** You enter hurt, or healing would have nothing to do. Whoever goes down gets as much again. */
const START_PCT = 60;
/** Fights that would never end stop here. */
const MOST_TICKS = 12_000;

/** Eleven types of attacks and all eight shapes. */
const ALL_KINDS = [25, 1, 4, 7, 133, 448, 473, 169, 248, 359] as const;
/** Kits that can do what a boon asks for, without another boon. */
const FITTING: Partial<Record<BoonId, readonly number[]>> = {
  'fire-passive': [4],
  'ice-passive': [7, 473, 105, 376, 150],
  'water-passive': [7],
};

/** `roller`: the good bot, but it also rolls whenever foes are near, as children do. */
export type Player = BotId | 'roller';

/** What is played 40 times: a build and who plays it. */
export interface Setup {
  readonly key: string;
  readonly mods: Mods;
  readonly player: Player;
  readonly kits: readonly number[];
}

export interface GiftCase {
  readonly name: string;
  readonly without: Setup;
  readonly with: Setup;
}

/**
 * One rule per kind of boon:
 * - **dodge**: both bots that dodge, the one that rolls when it must and the one that rolls whenever
 *   it can. The simple bot never dodges.
 * - **holding foes up** (slow, push, chill, stun): the good bot. The simple one makes no use of the
 *   room it gets, because it only looks up when it is nearly too late.
 * - everything else: the simple bot.
 */
export function playersOf(id: BoonId): readonly Player[] {
  if (partOf(id) === 'dodge') return ['good', 'roller'];
  return [HOLDING.includes(id) ? 'good' : 'simple'];
}

const setup = (what: string, mods: Mods, player: Player, kits: readonly number[]): Setup => ({
  key: `${what} | ${player} | ${kits.join()}`,
  mods,
  player,
  kits,
});

function boonCase(id: BoonId, rank: 1 | 2, player: Player): GiftCase {
  const kits = FITTING[id] ?? ALL_KINDS;
  const name = `${id} ★${rank}`;
  return {
    name: player === 'simple' ? name : `${name}, ${player} bot`,
    without: setup('nothing', NO_MODS, player, kits),
    with: setup(name, modsOf([id], [], rank), player, kits),
  };
}

/** The two boons with which a set of two is measured: they use what it makes better. */
const PAIRS: Readonly<Record<FamilyId, readonly [BoonId, BoonId]>> = {
  fire: ['fire-first', 'fire-passive'],
  electric: ['electric-first', 'electric-others'],
  ice: ['ice-first', 'ice-others'],
  water: ['water-first', 'water-passive'],
  grass: ['grass-first', 'grass-passive'],
  rock: ['rock-first', 'rock-passive'],
};

/** The set alone: the same boons, but the set they make does nothing. */
function setCases(family: FamilyId): GiftCase[] {
  const two = modsOf(PAIRS[family]);
  const four = modsOf(BOON_IDS.filter((id) => familyOf(id) === family));
  const noTwo: Mods = { ...two, sets: {}, healPct: 100 };
  const onlyTwo: Mods = { ...four, sets: { [family]: 2 } };
  const simple = (key: string, mods: Mods): Setup => setup(key, mods, 'simple', ALL_KINDS);
  const full = (player: Player): GiftCase => ({
    name: `${family}, four boons and sets, ${player} bot`,
    without: setup('nothing', NO_MODS, player, ALL_KINDS),
    with: setup(`${family} all`, four, player, ALL_KINDS),
  });
  return [
    {
      name: `${family} set 2`,
      without: simple(`${family} without set 2`, noTwo),
      with: simple(`${family} with set 2`, two),
    },
    {
      name: `${family} set 4`,
      without: simple(`${family} without set 4`, onlyTwo),
      with: simple(`${family} all`, four),
    },
    full('simple'),
    full('good'),
    full('roller'),
  ];
}

/** Everything there is, in the order of the cards. */
export function giftCases(): GiftCase[] {
  const boons = BOON_IDS.flatMap((id) =>
    playersOf(id).flatMap((player) => [boonCase(id, 1, player), boonCase(id, 2, player)]),
  );
  const items = ITEM_IDS.map((id): GiftCase => {
    const mods = modsOf([], [id]);
    return {
      name: id,
      without: setup('nothing', NO_MODS, 'simple', ALL_KINDS),
      with: setup(id, mods, 'simple', ALL_KINDS),
    };
  });
  return [...boons, ...FAMILIES.flatMap(setCases), ...items];
}

/* ------------------------------------------------------------------ playing */

export interface Fight {
  readonly ticks: number;
  readonly dealt: number;
  /** In thousandths of the maximum HP; negative when more came back than went. */
  readonly lost: number;
  /** The four Grass boons have done what they do once per run. */
  readonly revived: boolean;
}

/** Rolls towards where it walks as soon as it can, while somebody is within 4 tiles. */
function rollerBot(): Bot {
  const good = createBot('good');
  return (w) => {
    const input = good(w);
    if (w.h[H.dodgeCd] !== 0 || !isSomebodyNear(w)) return input;
    return encodeInput({ ...decodeInput(input), dodge: true });
  };
}

function isSomebodyNear({ h, foe }: World): boolean {
  for (let i = 0; i < FOE_CAP; i++) {
    if (foe.kind[i] === 0) continue;
    if ((foe.x[i]! - h[H.x]!) ** 2 + (foe.y[i]! - h[H.y]!) ** 2 < (4 * TILE) ** 2) return true;
  }
  return false;
}

/** Fight number `n` of a round; the seed names the round. */
export function playFight(
  { mods, player, kits }: Setup,
  n: number,
  seed: string,
  revived: boolean,
): Fight {
  const kit = kitOf(kits[n % kits.length]!)!;
  const room = ROOMS[Math.floor(n / kits.length) % ROOMS.length]!;
  const own = `${seed} ${n}`;
  const most = Math.trunc((kit.stats.hp * mods.hpPct) / 100);
  const start = Math.trunc((most * START_PCT) / 100);
  const w = createWorld(
    roomSpec({ room, kind: 'fight', risk: 0, warnPct: 100 }, own),
    heroFromKit(kit, mods, start, revived),
    own,
  );
  const bot = player === 'roller' ? rollerBot() : createBot(player);
  const { h } = w;
  let falls = 0;
  while (h[H.outcome] !== 1 && h[H.tick]! < MOST_TICKS) {
    stepWorld(w, bot(w));
    if (h[H.outcome] !== 2) continue;
    falls++;
    h[H.outcome] = 0;
    h[H.hp] = start;
  }
  return {
    ticks: h[H.tick]!,
    dealt: h[H.dealt]!,
    lost: ((start * (falls + 1) - h[H.hp]!) * 1000) / most,
    revived: h[H.revived] === 1,
  };
}

/** All fights of a round. The four rooms of a Pokémon belong together like those of a run. */
export function playRound(what: Setup, seed: string): Fight[] {
  const kits = what.kits.length;
  const fights: Fight[] = [];
  for (let n = 0; n < FIGHTS; n++) {
    const isFirst = Math.floor(n / kits) % ROOMS.length === 0;
    fights.push(playFight(what, n, seed, !isFirst && fights[n - kits]!.revived));
  }
  return fights;
}

/* ------------------------------------------------------------------- effect */

/** Percent, each with its standard error. */
export interface Effect {
  readonly dealtMore: number;
  readonly dealtError: number;
  readonly lostLess: number;
  readonly lostError: number;
  /** The larger one. */
  readonly effect: number;
}

/** Compares fights of the same numbers and seeds, in the same order. */
export function effectOf(without: readonly Fight[], withIt: readonly Fight[]): Effect {
  const [dealtMore, dealtError] = change(without, withIt, 'dealt');
  const [lostMore, lostError] = change(without, withIt, 'lost');
  const lostLess = -lostMore;
  return { dealtMore, dealtError, lostLess, lostError, effect: Math.max(dealtMore, lostLess) };
}

/**
 * How many percent a rate over all fights has changed, and the standard error of that by leaving out
 * every fight once (jackknife).
 */
function change(
  a: readonly Fight[],
  b: readonly Fight[],
  what: 'dealt' | 'lost',
): readonly [pct: number, error: number] {
  const sum = (list: readonly Fight[], key: 'ticks' | 'dealt' | 'lost'): number =>
    list.reduce((all, fight) => all + fight[key], 0);
  const [aSum, aTicks, bSum, bTicks] = [
    sum(a, what),
    sum(a, 'ticks'),
    sum(b, what),
    sum(b, 'ticks'),
  ];
  const pct = (as: number, at: number, bs: number, bt: number): number =>
    100 * (bs / bt / (as / at) - 1);
  const parts = a.map((one, n) => {
    const other = b[n]!;
    return pct(aSum - one[what], aTicks - one.ticks, bSum - other[what], bTicks - other.ticks);
  });
  const mean = parts.reduce((all, part) => all + part, 0) / parts.length;
  const spread = parts.reduce((all, part) => all + (part - mean) ** 2, 0);
  const error = Math.sqrt((spread * (parts.length - 1)) / parts.length);
  return [pct(aSum, aTicks, bSum, bTicks), error];
}
