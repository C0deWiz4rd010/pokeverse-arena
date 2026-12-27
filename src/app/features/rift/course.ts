import type { HeroSpec, RoomSpec } from '../../game/rift/types';
import type { World } from '../../game/rift/world';
import type { FrameMeter } from './rift-loop';
import type { RiftRun } from './run/rift-run';
import type { Lesson } from './tutorial/lesson';

/**
 * Rooms that are played one after the other: those of a run, or a demo from the address. The page
 * asks it what comes next and knows no rule of its own.
 */
export interface Course {
  /** Missing in a demo and in the tutorial. */
  readonly run?: RiftRun;
  /** Only in the tutorial: what you learn right now. */
  readonly lesson?: Lesson;
  /** Where the room is that is played now or, between two rooms, next. */
  readonly zone: RoomSpec['zone'];
  /** Everybody who can appear there, for the picture to load. */
  readonly species: readonly number[];
  /** Your Pokémon, for the names on the buttons. */
  readonly kit: Pick<HeroSpec, 'moves'>;
  /** Cards or doors come first, and only then the next room. */
  readonly resting: boolean;
  /** Attack 1 fires by itself: always, never, or (missing) as the controls decide. */
  readonly autoAttack?: boolean;
  /** Wants to know how long everything takes. */
  readonly meter?: FrameMeter;

  /** The world of the next room, from its beginning. */
  next(): World;
  /** After every tick, also when the room stands still because it is over. */
  ticked(w: World): void;
  /** Whether it is time to leave the room. */
  readonly over: boolean;
}
