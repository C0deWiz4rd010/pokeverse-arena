/** The targets of the 15 rounds and what the stakes change (`docs/poker-contract.md`, 2.6 and 2.9). */
import { BOSS_EVERY } from './bosses';

export const ROUNDS = 15;

const TARGETS: readonly number[] = [
  700, 900, 1000, 1700, 2200, 2900, 4700, 6000, 6300, 8000, 8000, 8000, 8700, 8700, 8700,
];

/** From this round on the highest stakes raise the targets once more. */
export const LATE_FROM = 7;

/** The rounds in which a target grows by 4 %. */
type Raise = 'all' | 'boss' | 'late';

const RAISED: Readonly<Record<Raise, (round: number) => boolean>> = {
  all: () => true,
  boss: (round) => round % BOSS_EVERY === 0,
  late: (round) => round >= LATE_FROM,
};

export interface Stake {
  /** Marks at the start of the run. */
  readonly marks: number;
  /** Marks for a boss, besides the normal ones. */
  readonly bossPay: number;
  /** What uncommon and rare charms cost more. */
  readonly dearer: number;
  /** Price of a release. */
  readonly release: number;
  /** One after the other, so two of them raise a target by more than 8 %. */
  readonly raises: readonly Raise[];
}

const EASIEST: Stake = { marks: 4, bossPay: 3, dearer: 0, release: 2, raises: [] };
const SECOND: Stake = { ...EASIEST, marks: 1 };
const THIRD: Stake = { ...SECOND, raises: ['all'] };
const FOURTH: Stake = { ...THIRD, bossPay: 1 };
const FIFTH: Stake = { ...FOURTH, raises: ['all', 'boss'] };
const SIXTH: Stake = { ...FIFTH, dearer: 1 };
const SEVENTH: Stake = { ...SIXTH, raises: ['all', 'boss', 'late'] };
const EIGHTH: Stake = { ...SEVENTH, release: 3 };

/** Stakes 1 to 8, each with everything the lower ones change. */
export const STAKES: readonly Stake[] = [
  EASIEST,
  SECOND,
  THIRD,
  FOURTH,
  FIFTH,
  SIXTH,
  SEVENTH,
  EIGHTH,
];

/** The points a round (1 to 15) asks for at a stake (1 to 8). */
export function targetOf(round: number, stake: number): number {
  return STAKES[stake - 1]!.raises.filter((raise) => RAISED[raise](round)).reduce(
    (target) => Math.floor((target * 104) / 5000) * 50,
    TARGETS[round - 1]!,
  );
}
