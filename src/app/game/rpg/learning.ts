/**
 * Learning, forgetting and ordering moves. Pure: PokéAPI data and engine moves come in, a changed
 * Pokémon comes out.
 */
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { isUsefulStatusMove } from '../engine/move-convert';
import type { BattleMove } from '../engine';
import type { PartyMon } from './rpg-types';

export const MOVE_SLOTS = 4;
/** What the move reminder charges for one move. */
export const REMINDER_FEE = 200;

/** Level-up moves of a species with the earliest level each is learned at (0: on evolving). */
export function levelUpTable(dto: Pick<PokemonDto, 'moves'>): Map<string, number> {
  const table = new Map<string, number>();
  for (const m of dto.moves ?? []) {
    for (const d of m.version_group_details) {
      if (d.move_learn_method.name !== 'level-up') continue;
      const prev = table.get(m.move.name);
      if (prev === undefined || d.level_learned_at < prev) table.set(m.move.name, d.level_learned_at);
    }
  }
  return table;
}

const byLevel = (table: ReadonlyMap<string, number>, keep: (level: number) => boolean): string[] =>
  [...table]
    .filter(([, level]) => keep(level))
    .sort((a, b) => a[1] - b[1])
    .map(([name]) => name);

/** Moves reached by growing from `from` to `to`. */
export function learnedBetween(table: ReadonlyMap<string, number>, from: number, to: number): string[] {
  return byLevel(table, (l) => l > from && l <= to);
}

/** Moves the new species offers the moment it evolves at `level`. */
export function learnedOnEvolution(table: ReadonlyMap<string, number>, level: number): string[] {
  return byLevel(table, (l) => l === 0 || l === level);
}

/** Everything the reminder can teach at `level`: all level-up moves not known now. */
export function forgottenMoves(table: ReadonlyMap<string, number>, level: number, known: readonly string[]): string[] {
  return byLevel(table, (l) => l <= level).filter((name) => !known.includes(name));
}

export function isDamaging(m: Pick<BattleMove, 'damageClass' | 'power'>): boolean {
  return m.damageClass !== 'status' && m.power > 0;
}

/** Whether the battle engine does something with the move. */
export function isUsableMove(m: BattleMove): boolean {
  return isDamaging(m) || isUsefulStatusMove(m);
}

/**
 * Whether the move in `slot` may give way to `next`: a damaging move has to remain, unless there
 * was none to begin with.
 */
export function canReplace(known: readonly BattleMove[], slot: number, next: BattleMove): boolean {
  return isDamaging(next) || !known.some(isDamaging) || known.some((m, i) => i !== slot && isDamaging(m));
}

/**
 * Put `name` into a free slot, or over `slot`. `maxPp` fills the new slot when PP are being
 * tracked. Returns null if the move is known already or there is no such place.
 */
export function teach(mon: PartyMon, name: string, maxPp: number, slot?: number): PartyMon | null {
  const moves = mon.moves;
  if (!moves || moves.includes(name)) return null;
  const at = slot ?? moves.length;
  if (at < 0 || at >= MOVE_SLOTS || at > moves.length) return null;
  const next = [...moves];
  next[at] = name;
  if (!mon.pp) return { ...mon, moves: next };
  const pp = [...mon.pp];
  pp[at] = maxPp;
  return { ...mon, moves: next, pp };
}

/** Swap two move slots, PP included. */
export function swapMoves(mon: PartyMon, a: number, b: number): PartyMon {
  const n = mon.moves?.length ?? 0;
  if (a === b || a < 0 || b < 0 || a >= n || b >= n) return mon;
  const swap = <T>(list: readonly T[]): T[] => {
    const out = [...list];
    [out[a], out[b]] = [out[b]!, out[a]!];
    return out;
  };
  return { ...mon, moves: swap(mon.moves!), ...(mon.pp ? { pp: swap(mon.pp) } : {}) };
}
