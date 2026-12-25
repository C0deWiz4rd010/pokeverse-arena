/**
 * The path of a run (`docs/rift-contract.md`, section 7): which boons can turn up, and what is
 * behind the doors. It follows from the seed alone and is never saved. Every zone has the same five
 * places, so a door offers a choice but never a longer way.
 */
import { SeededRng } from '../../core/utils/rng';
import { FAMILIES } from './boons';
import type { RiftMap, RiftState, RoomKind } from './types';

export const ROOMS_PER_ZONE = 5;
export const ROOMS = 3 * ROOMS_PER_ZONE;
export const LAST_ROOM = ROOMS - 1;
/** Boons of so many families turn up in one run, so that sets can be finished. */
const FAMILIES_PER_RUN = 4;

/** The places of a zone: a fight, a harder one or not, a break, once more, and the boss. */
const PLACES = ['start', 'fight', 'special', 'fight', 'boss'] as const;
const FIGHTS: readonly RoomKind[] = ['fight', 'elite'];
const SPECIALS: readonly RoomKind[] = ['shop', 'rest', 'riddle'];

/** What kind of place a room is, whatever the seed. */
export function placeOf(room: number): (typeof PLACES)[number] {
  return PLACES[room % ROOMS_PER_ZONE]!;
}

/** So many doors lead to a room, whatever the seed; one door means that you go straight in. */
export function doorCount(room: number): number {
  const place = placeOf(room);
  return place === 'start' || place === 'boss' ? 1 : 2;
}

export function buildMap(seed: string): RiftMap {
  const rng = new SeededRng(`${seed}:map:0`);
  const families = rng.shuffle(FAMILIES).slice(0, FAMILIES_PER_RUN);
  const doors = Array.from({ length: ROOMS }, (_, room): readonly RoomKind[] => {
    switch (placeOf(room)) {
      case 'start':
        return ['fight'];
      case 'boss':
        return ['boss'];
      case 'fight':
        return rng.shuffle(FIGHTS);
      case 'special':
        return rng.shuffle(SPECIALS).slice(0, 2);
    }
  });
  return { families, doors };
}

/** What the room of this state is. In the phase `fork` that is still the room you have done. */
export function kindOf(s: Pick<RiftState, 'room' | 'path'>, map: RiftMap): RoomKind {
  const doors = map.doors[s.room] ?? [];
  return doors[s.path[s.room] ?? 0] ?? doors[0] ?? 'fight';
}
