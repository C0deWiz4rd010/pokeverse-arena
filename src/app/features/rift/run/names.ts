/** What zones and rooms are called and how they look. English keys, for the `t` pipe. */
import type { IconName } from '../../../core/ui/icon/icons.data';
import type { RoomKind, RoomSpec } from '../../../game/rift/types';

export const ZONE_NAMES: Readonly<Record<RoomSpec['zone'], string>> = {
  0: 'Blossom Meadow',
  1: 'Crystal Cave',
  2: 'Starfall Crater',
};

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
