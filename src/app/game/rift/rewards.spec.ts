import { rewardOf } from './rewards';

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
