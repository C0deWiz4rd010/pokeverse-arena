/**
 * What a run leaves behind (`docs/rift-contract.md`, section 8). Both functions may run again for the
 * same run at any time, because a tab can die between two writes: nothing counts twice, and the same
 * object comes back when there is nothing new.
 */
import { buildMap, kindOf } from './map';
import { SHARDS_MOST, newestOf, type RiftMeta, type RiftSeen } from './meta';
import { openedBy, shardsOf } from './risk';
import { roomSpec } from './rooms';
import { offersOf } from './run';
import type { RiftState, RiskLevel } from './types';

/** The room you got to, 1 to 15. */
export function roomReached({ room }: Pick<RiftState, 'room'>): number {
  return room + 1;
}

/**
 * Counts a run that is over, was given up or gives way to a new one. Its shards stay in every case;
 * the seed ends all further tries. A daily run counts like any other, but it opens no level of risk:
 * its level is the same for everybody, so nobody has chosen it.
 */
export function bankRun(meta: RiftMeta, seed: string, s: RiftState): RiftMeta {
  if (meta.settled.includes(seed)) return meta;
  return {
    ...noteSeen(meta, seed, s),
    settled: newestOf([...meta.settled, seed]),
    shards: Math.min(SHARDS_MOST, meta.shards + shardsOf(s)),
    runs: meta.runs + 1,
    wins: meta.wins + Number(s.won),
    best: Math.max(meta.best, roomReached(s)),
    won: s.won ? joined(meta.won, [s.species]) : meta.won,
    risk: s.won && !s.daily ? higher(meta.risk, openedBy(s.risk)) : meta.risk,
  };
}

function higher(a: RiskLevel, b: RiskLevel): RiskLevel {
  return a > b ? a : b;
}

/** Writes down the cards on the table, your build, and who was in the rooms behind you. */
export function noteSeen(meta: RiftMeta, seed: string, s: RiftState): RiftMeta {
  const now = seenIn(s, seed);
  const old = meta.seen;
  const seen: RiftSeen = {
    boons: joined(old.boons, now.boons),
    items: joined(old.items, now.items),
    foes: joined(old.foes, now.foes),
    bosses: joined(old.bosses, now.bosses),
  };
  const isOld = (Object.keys(old) as (keyof RiftSeen)[]).every((part) => seen[part] === old[part]);
  return isOld ? meta : { ...meta, seen };
}

/** Both lists without doubles; the first one itself when nothing is new. */
function joined<T>(old: readonly T[], more: readonly T[]): readonly T[] {
  const all = new Set([...old, ...more]);
  return all.size === old.length ? old : [...all];
}

function seenIn(s: RiftState, seed: string): RiftSeen {
  const map = buildMap(seed);
  const cards = s.phase === 'offer' || s.phase === 'shop' ? offersOf(s, seed) : [];
  const foes: number[] = [];
  const bosses: RiftSeen['bosses'][number][] = [];
  for (let room = 0; room <= s.room; room++) {
    const kind = kindOf({ room, path: s.path }, map);
    if (kind === 'shop' || kind === 'rest' || kind === 'riddle') continue;
    const isDone = room < s.room || s.won || (s.phase !== 'room' && s.phase !== 'end');
    // Nobody has been in the room that is still to be played; where a run ended, the first wave came.
    if (!isDone && s.phase !== 'end') continue;
    const { waves, boss } = roomSpec({ room, kind, risk: s.risk, warnPct: 100 }, seed);
    if (boss) bosses.push(boss);
    for (const wave of isDone ? waves : waves.slice(0, 1)) {
      foes.push(...wave.foes.map(({ species }) => species));
    }
  }
  return {
    boons: [
      ...s.build.boons.map(({ id }) => id),
      ...cards.flatMap((card) => (card.t === 'boon' ? [card.id] : [])),
    ],
    items: [...s.build.items, ...cards.flatMap((card) => (card.t === 'item' ? [card.id] : []))],
    foes,
    bosses,
  };
}
