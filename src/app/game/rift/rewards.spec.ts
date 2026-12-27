import { rewardOf } from './rewards';
import { RISKS, shardsOf } from './risk';

/**
 * What the players of `rift-sim.mjs` have beaten and how many seconds they needed until they left
 * after room 5, 10 or 15 or fell before (2016 runs each, half of them with a full camp, risk 0).
 * Nothing but the fights is simulated, so the seconds hold a guess for the rest: somebody in a hurry,
 * 3 s for the cards, 6 s for a special room, 2 s for a door and 8 s around a run. That is the hard
 * case, because the more time goes by between two runs, the more a long one is worth.
 */
const MEASURED = {
  simple: [
    { fights: 1.99, elites: 1.01, bosses: [0.92, 0, 0], seconds: 170 },
    { fights: 3.49, elites: 1.71, bosses: [0.92, 0.55, 0], seconds: 351 },
    { fights: 4.11, elites: 1.95, bosses: [0.92, 0.55, 0.18], seconds: 434 },
  ],
  walker: [
    { fights: 1.99, elites: 1.01, bosses: [1, 0, 0], seconds: 172 },
    { fights: 3.99, elites: 1.98, bosses: [1, 0.98, 0], seconds: 412 },
    { fights: 5.79, elites: 2.81, bosses: [1, 0.98, 0.84], seconds: 656 },
  ],
  good: [
    { fights: 1.99, elites: 1.01, bosses: [1, 0, 0], seconds: 172 },
    { fights: 4.02, elites: 1.98, bosses: [1, 1, 0], seconds: 412 },
    { fights: 6.03, elites: 2.96, bosses: [1, 1, 1], seconds: 683 },
  ],
};
const BOSS_ROOMS = [4, 9, 14];

const bossShards = BOSS_ROOMS.map((room) => rewardOf('boss', room).shards);

it.each(Object.entries(MEASURED))(
  'whoever plays to the end gets more shards a minute than who leaves after a boss (%s)',
  (_, stops) => {
    const [first, second, full] = stops.map(({ fights, elites, bosses, seconds }) => {
      const shards =
        fights * rewardOf('fight', 0).shards +
        elites * rewardOf('elite', 0).shards +
        bosses.reduce((sum, beaten, zone) => sum + beaten * bossShards[zone]!, 0);
      return (60 * shards) / seconds;
    });
    expect(full).toBeGreaterThan(first!);
    expect(full).toBeGreaterThan(second!);
  },
);

it('the three bosses of a won run bring 45 shards together', () => {
  expect(bossShards).toEqual([5, 15, 25]);
});

/**
 * The same players at risk 1 to 5 (1008 runs each, half of them with a full camp). Per run: Rift shards
 * without the bonus, the bonus of {@link shardsOf}, seconds. Repeat it when rewards, bonus or risk change.
 */
type Stop = readonly [shards: number, bonus: number, seconds: number];
type Stops = readonly [first: Stop, second: Stop, full: Stop];
const AT_RISK: Readonly<Record<string, readonly Stops[]>> = {
  // Won: 13.0, 8.1, 6.0, 1.9 and 1.0 % of the runs, instead of 17.0 % without risk.
  simple: [
    [
      [12.5, 0, 182],
      [25.33, 0.83, 366],
      [30.29, 1.32, 438],
    ],
    [
      [12.54, 0, 181],
      [23.63, 1.64, 344],
      [26.76, 2.28, 391],
    ],
    [
      [12.52, 0, 181],
      [22.8, 2.37, 333],
      [25.23, 3.1, 374],
    ],
    [
      [12.41, 0, 181],
      [19.53, 2.13, 305],
      [20.38, 2.47, 323],
    ],
    [
      [12.07, 0, 179],
      [17.82, 2.23, 286],
      [18.46, 2.55, 303],
    ],
  ],
  // 80.7, 70.9, 66.9, 55.1 and 55.1 % instead of 83.6 %.
  walker: [
    [
      [12.95, 0, 185],
      [35.34, 1.64, 440],
      [62.25, 4.33, 700],
    ],
    [
      [12.94, 0, 184],
      [34.73, 3.53, 434],
      [58.53, 8.29, 668],
    ],
    [
      [12.95, 0, 184],
      [34.88, 5.45, 435],
      [57.44, 12.3, 663],
    ],
    [
      [12.94, 0, 184],
      [34.3, 7.35, 431],
      [53.15, 14.87, 633],
    ],
    [
      [12.94, 0, 184],
      [34.23, 9.19, 432],
      [53.03, 18.86, 639],
    ],
  ],
  // At least 99 % everywhere.
  good: [
    [
      [12.95, 0, 184],
      [35.96, 1.68, 441],
      [68.83, 4.98, 739],
    ],
    [
      [12.95, 0, 184],
      [35.97, 3.74, 441],
      [68.77, 10.29, 738],
    ],
    [
      [12.95, 0, 184],
      [35.97, 5.74, 442],
      [68.75, 15.71, 739],
    ],
    [
      [12.95, 0, 184],
      [35.97, 7.98, 442],
      [68.74, 21.01, 741],
    ],
    [
      [12.95, 0, 184],
      [35.97, 9.98, 443],
      [68.71, 26.85, 753],
    ],
  ],
};
const perMinute = ([shards, bonus, seconds]: Stop): number => (60 * (shards + bonus)) / seconds;

describe('with the bonus of the risk levels', () => {
  const cases = Object.entries(AT_RISK).flatMap(([player, levels]) =>
    levels.map((stops, i) => [player, i + 1, stops.map(perMinute)] as const),
  );

  it.each(cases)(
    'a whole run pays more a minute than one ended after the first boss (%s, %i)',
    (...one) => {
      const [first, , full] = one[2];
      expect(full).toBeGreaterThan(first!);
    },
  );

  it.each(cases)(
    'and than one ended after the second boss (%s, %i)',
    (player, risk, [, second, full]) => {
      // The beginner wins 1 or 2 of 100 runs at the last two levels, and the last zone pays them as much
      // a minute as the two before it: 0.4 and 0.8 % less, with an error of 0.5 %. Twice the bonus on the
      // last boss would not change that, but pay good players 12 % more.
      const isEven = player === 'simple' && risk > 3;
      expect(full! / second!).toBeGreaterThan(isEven ? 0.98 : 1);
    },
  );

  it('was measured with the rewards and the bonus as they are', () => {
    expect([rewardOf('fight', 0).shards, rewardOf('elite', 0).shards]).toEqual([2, 4]);
    // The means of the good player: hardly any run falls, so the bonus is nearly that of the mean.
    AT_RISK['good']!.forEach(([, , [shards, bonus]], i) => {
      const risk = RISKS[i + 1]!;
      const own = shardsOf({ shards: Math.round(shards), risk }) - Math.round(shards);
      expect(Math.abs(own - bonus)).toBeLessThan(1);
    });
  });
});
