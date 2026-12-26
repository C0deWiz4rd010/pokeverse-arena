/**
 * What `tools/rift-sim.mjs` says about the games it has played. Every function prints a table, unless
 * `json` is set, and returns its rows. Behind each number stands its standard error.
 */

/* -------------------------------------------------------------- statistics */

const sum = (list) => list.reduce((all, value) => all + value, 0);
const mean = (list) => (list.length ? sum(list) / list.length : NaN);

/** Standard error of the mean. */
function errorOf(list) {
  const middle = mean(list);
  const spread = sum(list.map((value) => (value - middle) ** 2)) / Math.max(1, list.length - 1);
  return Math.sqrt(spread / list.length);
}

/** Share of `true`, in percent. */
const share = (list) => {
  const values = list.map((one) => (one ? 100 : 0));
  return { value: mean(values), error: errorOf(values) };
};
const average = (list) => ({ value: mean(list), error: errorOf(list) });

function median(list) {
  const sorted = [...list].sort((a, b) => a - b);
  const half = sorted.length / 2;
  return sorted.length ? (sorted[Math.ceil(half) - 1] + sorted[Math.floor(half)]) / 2 : NaN;
}
/** The error of a median is about a quarter larger than that of the mean. */
const middle = (list) => ({ value: median(list), error: 1.25 * errorOf(list) });

const text = ({ value, error }, digits = 1) =>
  Number.isNaN(value) ? '-' : `${value.toFixed(digits)} +-${error.toFixed(digits)}`;
const signed = (one, digits) => (one.value >= 0 ? '+' : '') + text(one, digits);
const round = ({ value, error }) => [+value.toFixed(2), +error.toFixed(2)];

const groupBy = (list, keyOf) => {
  const groups = new Map();
  for (const one of list) {
    const key = keyOf(one);
    groups.set(key, [...(groups.get(key) ?? []), one]);
  }
  return groups;
};

const counts = (list) =>
  Object.entries(list)
    .sort(([, a], [, b]) => b - a)
    .map(([name, value]) => `${name} ${value}`)
    .join(', ');

/* ----------------------------------------------------------- fights in a row */

export function fights(played, { rooms, kind, seed, late, json }) {
  const rows = played.map(({ plan, results }) => fightRow(plan, results));
  if (json) return rows;
  const bots = late === undefined ? '' : `, simple bot leaves ${late} ticks before the end`;
  const which = `${rooms[0]} to ${rooms.at(-1)}`;
  console.log(`${kind} rooms ${which}, HP carried over, no boons, seeds "${seed}"${bots}\n`);
  for (const row of rows) {
    const [won, error] = row.winPct;
    const endless = row.endless ? `, ${row.endless} WITHOUT AN END` : '';
    console.log(
      `${row.bot} bot, kit ${row.species}: won ${won.toFixed(1)} +-${error.toFixed(1)} % of ` +
        `${row.runs}, ${row.secondsPerRoom[0]} +-${row.secondsPerRoom[1]} s per room${endless}`,
    );
    console.log(`  lost in room: ${counts(row.lostIn) || 'none'}`);
    console.log(`  HP lost per room: ${counts(row.takenPerRoom) || 'none'}`);
    console.log(`  warnings per room: ${counts(row.warningsPerRoom)}`);
  }
  for (const [bot, some] of groupBy(played, ({ plan }) => plan.bot)) {
    const won = some.flatMap(({ results }) => results.map(isDone));
    console.log(`\nall kits, ${bot} bot: won ${text(share(won))} % of ${won.length}`);
  }
  return rows;
}

const isDone = (run) => run.at(-1).outcome === 'cleared';

function fightRow({ species, bot, rooms }, results) {
  const played = results.flat();
  const lostIn = {};
  for (const { room, outcome } of results.map((run) => run.at(-1))) {
    if (outcome === 'down') lostIn[room] = (lostIn[room] ?? 0) + 1;
  }
  const perRoom = (what) => {
    const all = {};
    for (const room of played) {
      for (const [name, value] of Object.entries(room[what])) all[name] = (all[name] ?? 0) + value;
    }
    return Object.fromEntries(
      Object.entries(all).map(([name, value]) => [name, +(value / played.length).toFixed(1)]),
    );
  };
  return {
    species,
    bot,
    runs: results.length,
    rooms: rooms.length,
    winPct: round(share(results.map(isDone))),
    endless: played.filter(({ outcome }) => outcome === 'running').length,
    secondsPerRoom: round(average(played.map(({ ticks }) => ticks / 60))),
    lostIn,
    takenPerRoom: perRoom('taken'),
    warningsPerRoom: perRoom('warnings'),
  };
}

/* --------------------------------------------------------------- whole runs */

/** So many points below the average a kit may lie (contract, section 7). */
const KIT_BAND = 15;
const fightMinutes = ({ rooms }) => sum(rooms.map(({ ticks }) => ticks)) / 3600;

export function runs(played, { seed, risk, json }) {
  const rows = [...groupBy(played, ({ plan }) => plan.player)].map(([player, some]) =>
    runRow(player, some),
  );
  if (json) return rows;
  console.log(`Whole runs, risk ${risk}, seeds "${seed}"`);
  for (const row of rows) printRun(row);
  return rows;
}

function runRow(player, played) {
  const all = played.flatMap(({ results }) => results);
  const won = all.filter((run) => run.won);
  const lostIn = {};
  for (const run of all) {
    const { room } = run.rooms.at(-1);
    if (!run.won && run.endless === null) lostIn[room] = (lostIn[room] ?? 0) + 1;
  }
  return {
    player,
    runs: all.length,
    won: share(all.map((run) => run.won)),
    minutes: middle(won.map(fightMinutes)),
    boons: average(won.map(({ state }) => state.build.boons.length)),
    items: average(won.map(({ state }) => state.build.items.length)),
    endless: all.filter((run) => run.endless !== null).length,
    lostIn,
    kits: played.map(({ plan, results }) => ({
      species: plan.species,
      won: share(results.map((run) => run.won)),
    })),
    bosses: [4, 9, 14].map((room) => {
      const met = played.map(({ plan, results }) => ({
        species: plan.species,
        rooms: results.flatMap((run) => run.rooms.filter((one) => one.room === room)),
      }));
      return bossRow(room, met);
    }),
  };
}

/** Everybody who met the boss of a room, by kit. */
function bossRow(room, met) {
  const all = met.flatMap(({ rooms }) => rooms);
  const times = met
    .map(({ species, rooms }) => ({
      species,
      seconds: median(rooms.filter(isBeaten).map(({ ticks }) => ticks / 60)),
    }))
    .filter(({ seconds }) => !Number.isNaN(seconds))
    .sort((a, b) => b.seconds - a.seconds);
  const usual = median(times.map(({ seconds }) => seconds));
  return {
    room,
    met: all.length,
    entered: average(all.map(({ enteredPct }) => enteredPct)),
    beaten: share(all.map(isBeaten)),
    // Over the kits, so that a kit which gets there more often does not count more.
    seconds: { value: usual, error: middle(times.map(({ seconds }) => seconds)).error },
    slowest: times[0] ? { species: times[0].species, times: times[0].seconds / usual } : null,
  };
}
const isBeaten = ({ outcome }) => outcome === 'cleared';

function printRun(row) {
  const { player, won, minutes, kits } = row;
  const endless = row.endless ? `, ${row.endless} WITHOUT AN END` : '';
  console.log(`\n${player}: won ${text(won)} % of ${row.runs}${endless}`);
  console.log(
    `  won runs: ${text(minutes)} minutes of fights (median), ${text(row.boons)} boons, ` +
      `${text(row.items)} items`,
  );
  for (const boss of row.bosses) printBoss(boss);
  console.log(`  lost in room: ${counts(row.lostIn) || 'none'}`);
  const least = won.value - KIT_BAND;
  const list = [...kits].sort((a, b) => a.won.value - b.won.value);
  console.log(`  by kit (! = more than ${KIT_BAND} points below the average):`);
  for (let at = 0; at < list.length; at += 6) {
    const some = list.slice(at, at + 6);
    console.log(
      '    ' +
        some
          .map(({ species, won: own }) =>
            `${own.value < least ? '!' : ''}${species}: ${text(own, 0)}`.padEnd(15),
          )
          .join(''),
    );
  }
}

function printBoss({ room, met, entered, beaten, seconds, slowest }) {
  const slow = slowest ? `, slowest kit ${slowest.species} x${slowest.times.toFixed(2)}` : '';
  console.log(
    `  boss of room ${room}: beaten ${text(beaten)} % of ${met}, who came with ` +
      `${text(entered, 0)} % HP; ${text(seconds)} s${slow}`,
  );
}

/* ------------------------------------------------------- gifts in whole runs */

export function giftRuns(played, { seed, json }) {
  const rows = [];
  for (const [player, some] of groupBy(played, ({ plan }) => plan.player)) {
    const wonBy = new Map(
      [...groupBy(some, ({ plan }) => plan.gift)].map(([gift, list]) => [
        gift,
        list.flatMap(({ results }) => results.map((run) => (run.won ? 100 : 0))),
      ]),
    );
    const without = wonBy.get(undefined);
    rows.push({ player, gift: 'nothing', pairs: without.length, won: round(average(without)) });
    for (const [gift, having] of wonBy) {
      if (!gift) continue;
      // The same run twice, so what both have in common falls out of the error.
      const more = average(having.map((value, n) => value - without[n]));
      rows.push({ player, gift, pairs: having.length, more: round(more) });
    }
  }
  if (json) return rows;
  console.log(`Whole runs with a gift from the start and without, in points, seeds "${seed}"`);
  for (const { player, gift, pairs, won, more } of rows) {
    if (won) console.log(`\n${player}, ${pairs} pairs: won ${won[0]} +-${won[1]} % with nothing`);
    else
      console.log(`  ${gift.padEnd(18)}${signed({ value: more[0], error: more[1] }).padStart(12)}`);
  }
  return rows;
}

/* ------------------------------------------------------------- bosses alone */

export function bosses(played, { seed, hp, json }) {
  const rows = [];
  for (const [player, some] of groupBy(played, ({ plan }) => plan.player)) {
    for (const [room, list] of groupBy(some, ({ plan }) => plan.room)) {
      const kits = list
        .map(({ plan, results }) => ({ species: plan.species, won: share(results.map(isBeaten)) }))
        .sort((a, b) => b.won.value - a.won.value);
      const met = list.map(({ plan, results }) => ({ species: plan.species, rooms: results }));
      rows.push({ player, ...bossRow(room, met), kits });
    }
  }
  if (json) return rows;
  console.log(`Bosses alone, ${hp} % HP at the door, seeds "${seed}"\n`);
  for (const row of rows) {
    const most = row.kits.slice(0, 4).map(({ species, won }) => `${species}: ${text(won, 0)}`);
    console.log(
      `${row.player}, room ${row.room}: won ${text(row.beaten)} % of ${row.met}, ` +
        `${text(row.seconds)} s; most often ${most.join(', ')}`,
    );
  }
  const all = played.flatMap(({ results }) => results.map(isBeaten));
  console.log(`\nall together: ${text(share(all))} % of ${all.length}`);
  return rows;
}

/* ------------------------------------------------------ gifts in 40 fights */

export function gifts(rows, { rounds, seed, json }) {
  if (json) return rows;
  console.log(`${rounds} x 40 fights, seeds "${seed}"; percent, with standard error\n`);
  console.log(`${' '.repeat(32)}${'deals more'.padStart(15)}${'loses less'.padStart(15)}  effect`);
  for (const row of rows) {
    const dealt = text({ value: row.dealtMore, error: row.dealtError });
    const lost = text({ value: row.lostLess, error: row.lostError });
    console.log(
      row.name.padEnd(32) +
        dealt.padStart(15) +
        lost.padStart(15) +
        row.effect.toFixed(1).padStart(8),
    );
  }
  return rows;
}

/* ------------------------------------------------- the way out of a pattern */

export function proof(rows, { json }) {
  if (json) return rows;
  console.log('Attacks of the bosses, for the slowest Pokémon without a dodge.');
  console.log('waits: ticks everybody can stand still and still walk out of the first part');
  console.log('caught: places without a way out; careless: the shortest way each time is wrong\n');
  for (const { name, cases, still, caught, careless, worst } of rows) {
    const where = caught + careless > 0 ? `, for example ${worst.join(' ')}` : '';
    console.log(
      `${name.padEnd(46)}${String(cases).padStart(8)} places, waits ${still}, ` +
        `caught ${caught}, careless ${careless}${where}`,
    );
  }
  return rows;
}
