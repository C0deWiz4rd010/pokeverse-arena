/** What zones and rooms are called and how they look. English keys, for the `t` pipe. */
import { tr, type I18nText } from '../../../core/i18n/i18n-params';
import type { IconName } from '../../../core/ui/icon/icons.data';
import { ROOMS_PER_ZONE } from '../../../game/rift/map';
import { zoneOf } from '../../../game/rift/rooms';
import type { BossId, RoomKind, RoomSpec } from '../../../game/rift/types';

export const ZONE_NAMES: Readonly<Record<RoomSpec['zone'], string>> = {
  0: 'Blossom Meadow',
  1: 'Crystal Cave',
  2: 'Starfall Crater',
};

/** Where a room of the run is: "Crystal Cave, room 2 of 5". */
export function placeText(room: number): I18nText {
  const zone = tr(ZONE_NAMES[zoneOf(room)]);
  return tr('{0}, room {1} of {2}', [zone, (room % ROOMS_PER_ZONE) + 1, ROOMS_PER_ZONE]);
}

export interface RoomFace {
  readonly icon: IconName;
  readonly name: string;
  /** What happens in there, in one sentence. */
  readonly text: string;
  /** A colour of its own beside icon and name, never instead of them. */
  readonly color: string;
}

export const ROOM_FACES: Readonly<Record<RoomKind, RoomFace>> = {
  fight: {
    icon: 'swords',
    name: 'Battle',
    text: 'Foes come in three waves.',
    color: 'var(--accent)',
  },
  elite: {
    icon: 'trophy',
    name: 'Elite',
    text: 'In the last wave a much stronger foe joins in.',
    color: 'var(--danger)',
  },
  boss: {
    icon: 'skull',
    name: 'Boss',
    text: 'The strongest foe of this place is waiting.',
    color: 'var(--danger)',
  },
  shop: {
    icon: 'building-2',
    name: 'Trader',
    text: 'Spend your Sparks on cards and healing.',
    color: 'var(--accent-3)',
  },
  rest: {
    icon: 'moon',
    name: 'Rest',
    text: 'Get HP back or make one of your cards better.',
    color: 'var(--success)',
  },
  riddle: {
    icon: 'scroll-text',
    name: 'Riddle',
    text: 'Answer a question about types. The right answer wins a card.',
    color: 'var(--accent-2)',
  },
};

/**
 * What is said about a boss when it comes and when half its HP are gone: the one thing that helps
 * against it, in one breath. The first is read during the countdown, the second stays for some seconds
 * of the fight. It is called what its species is called.
 */
export const BOSS_HINTS: Readonly<Record<BossId, readonly [first: string, second: string]>> = {
  snorlax: ['It jumps right at you. Run out of the circle!', 'Now it jumps twice in a row!'],
  steelix: [
    // Not "hide behind a pillar": that stops the lanes, but the cross starts where you stand.
    'Most of its attacks are straight lanes. Step between them!',
    'Now a cross follows right after the lanes!',
  ],
  giratina: [
    'Its ghost rays go through pillars. Step between the rays!',
    'Now a second attack always follows right away!',
  ],
};
