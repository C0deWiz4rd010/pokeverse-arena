/** The share text of a Daily Run. It names no card, no foe and nothing of the player. */
import { interpolate } from '../../core/i18n/i18n-params';
import type { ShareWording } from '../daily/daily';
import { roomsCleared } from './daily';
import { ROOMS, ROOMS_PER_ZONE } from './map';
import type { RiftState } from './types';

export interface RiftShareInput {
  readonly day: string;
  readonly seed: string;
  /** A run that is over. */
  readonly state: RiftState;
  /** Pass it only for today's run; shown from two days on. */
  readonly streak?: number;
}

const ENGLISH: ShareWording = {
  t: (text, params) => interpolate(text, params),
  plural: (count, one, other) => interpolate(count === 1 ? one : other, [count]),
  date: (key) => key,
};

/** Done, lost, not reached; one line for each zone. A room in which the run was ended is not lost. */
function squares({ won, hp }: RiftState, done: number): readonly string[] {
  const lost = !won && hp === 0 ? done : -1;
  return Array.from({ length: ROOMS / ROOMS_PER_ZONE }, (_, zone) =>
    Array.from({ length: ROOMS_PER_ZONE }, (__, i) => {
      const room = zone * ROOMS_PER_ZONE + i;
      return room < done ? '🟩' : room === lost ? '🟥' : '⬜';
    }).join(''),
  );
}

export function buildRiftShare(
  { day, seed, state, streak = 0 }: RiftShareInput,
  say: ShareWording = ENGLISH,
): string {
  const done = roomsCleared(state, seed);
  const rooms = say.t('{0} of {1} rooms done', [done, ROOMS]);
  return [
    say.t('PokéVerse Rift Hunter · {0}', [say.date(day)]),
    state.won ? `🏆 ${rooms}` : rooms,
    ...squares(state, done),
    ...(streak >= 2 ? [say.t('🔥 {0}-day streak', [streak])] : []),
    say.t('Same rooms for every trainer — PokéVerse Arena'),
  ].join('\n');
}
