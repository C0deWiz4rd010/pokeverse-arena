/**
 * Plays Rift Hunter rooms without a browser and says how hard they are: win rate, time, damage by
 * who dealt it and how many attacks were announced. The bots are in src/testing/rift-bot.ts.
 *
 *   node tools/rift-sim.mjs --seeds 300 --bot simple --kits free --zone 1 --rooms 5
 *
 * Options, all of them optional:
 *   --seeds N      seeds per kit (200)          --seed TEXT   beginning of every seed (sim)
 *   --bot ID       simple, good or both (simple)
 *   --kits LIST    free, all, or dex numbers like 25,448 (free)
 *   --zone 1|2|3   the zone of the rooms (1)    --rooms N     rooms in a row, HP carried over (5)
 *   --room N       start with this room, 0 to 14, instead of the first of the zone
 *   --kind KIND    fight or elite (fight)       --threads N   worker threads, 1 to 12 (8)
 *   --late N       ticks before the end at which the simple bot leaves a warning, 0 = never (15)
 *   --json         one line of JSON per kit and bot instead of a table
 *
 * With --gifts it measures boons, sets and items instead (src/testing/rift-measure.ts):
 *
 *   node tools/rift-sim.mjs --gifts --rounds 10 --seed report
 *
 *   --gifts        what each of them changes in the same 40 fights, with its standard error
 *   --rounds N     rounds of 40 fights (10)     --only TEXT   only those whose name contains it
 *   --seed, --threads and --json as above; all other options are not used
 *
 * Tune with one --seed and report the numbers of another one, with at least 2000 seeds per kit:
 * whoever tunes until the numbers of one sample look right has fitted them to that sample. A
 * win rate also hangs on --late, so it compares rooms and kits, not players.
 *
 * The simulation is bundled in memory with esbuild, which Angular brings along: plain Node cannot
 * load it, because game code imports without file extensions. The same options always give the same
 * numbers, however many threads there are.
 */
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const MAX_THREADS = 12;
/** Seeds per piece of work. */
const BATCH = 10;

if (isMainThread) await main();
else await work();

/* ------------------------------------------------------------------ worker */

async function work() {
  const { playRooms, playRound } = await import(asModule(workerData.code));
  parentPort.on('message', (job) => {
    const { plan, setup, seeds } = job;
    if (setup) parentPort.postMessage({ ...job, fights: playRound(setup, job.seed) });
    else parentPort.postMessage({ plan, runs: seeds.map((seed) => playRooms(plan, seed)) });
  });
}

function asModule(code) {
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const options = readOptions(process.argv.slice(2));
  const started = performance.now();
  const code = await bundle();
  if (options.gifts) return measureGifts(code, options);
  const { FREE_KITS, ALL_KITS } = await import(asModule(code));
  const kits =
    { free: FREE_KITS, all: ALL_KITS }[options.kits] ?? options.kits.split(',').map(Number);
  const unknown = kits.filter((kit) => !ALL_KITS.includes(kit));
  if (unknown.length) fail(`no kit for ${unknown.join(', ')}; there are ${ALL_KITS.join(', ')}`);

  const plans = options.bots.flatMap((bot) =>
    kits.map((species) => ({
      species,
      bot,
      kind: options.kind,
      rooms: options.rooms,
      late: options.late,
    })),
  );
  const runs = new Map(plans.map((plan) => [keyOf(plan), []]));
  await playAll(code, options.threads, jobsFor(plans, options), ({ plan, runs: some }) =>
    runs.get(keyOf(plan)).push(...some),
  );
  const seconds = (performance.now() - started) / 1000;
  const rows = plans.map((plan) => summary(plan, runs.get(keyOf(plan))));
  if (options.json) for (const row of rows) console.log(JSON.stringify(row));
  else print(rows, options, seconds);
}

function keyOf({ species, bot }) {
  return `${bot} ${species}`;
}

function fail(message) {
  console.error(`rift-sim: ${message}`);
  process.exit(1);
}

function readOptions(args) {
  const given = {
    seeds: '200',
    seed: 'sim',
    bot: 'simple',
    kits: 'free',
    zone: '1',
    rooms: '5',
    room: '',
    kind: 'fight',
    late: '',
    threads: '8',
    json: false,
    gifts: false,
    rounds: '10',
    only: '',
  };
  for (let i = 0; i < args.length; i++) {
    const name = args[i].replace(/^--/, '');
    if (!args[i].startsWith('--') || !(name in given)) fail(`what is "${args[i]}"?`);
    given[name] =
      typeof given[name] === 'boolean' ? true : (args[++i] ?? fail(`${name} needs a value`));
  }
  const whole = (name, least, most) => {
    const value = Number(given[name]);
    if (!Number.isInteger(value) || value < least || value > most)
      fail(`--${name} is a number from ${least} to ${most}`);
    return value;
  };
  const oneOf = (name, values) =>
    values.includes(given[name]) ? given[name] : fail(`--${name} is one of ${values.join(', ')}`);
  const first = given.room === '' ? (whole('zone', 1, 3) - 1) * 5 : whole('room', 0, 14);
  const rooms = Array.from({ length: whole('rooms', 1, 15) }, (_, n) => first + n);
  if (rooms.at(-1) > 14) fail('room 14 is the last one');
  const bot = oneOf('bot', ['simple', 'good', 'both']);
  return {
    seeds: whole('seeds', 1, 1_000_000),
    seed: given.seed,
    bots: bot === 'both' ? ['simple', 'good'] : [bot],
    kits: given.kits,
    kind: oneOf('kind', ['fight', 'elite']),
    late: given.late === '' ? undefined : whole('late', 0, 60),
    rooms,
    threads: whole('threads', 1, MAX_THREADS),
    json: given.json,
    gifts: given.gifts,
    rounds: whole('rounds', 1, 1000),
    only: given.only,
  };
}

/** The simulation and the bots as one module, never written to disk. */
async function bundle() {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = await build({
    stdin: {
      contents: `export { FREE_KITS, playRooms } from './src/testing/rift-bot';
export { giftCases, playRound, effectOf } from './src/testing/rift-measure';
import { KITS } from './src/app/game/rift/data/kits';
export const ALL_KITS = KITS.map((kit) => kit.species);`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
  });
  return result.outputFiles[0].text;
}

function jobsFor(plans, { seeds, seed }) {
  return plans.flatMap((plan) =>
    Array.from({ length: Math.ceil(seeds / BATCH) }, (_, b) => ({
      plan,
      seeds: Array.from(
        { length: Math.min(BATCH, seeds - b * BATCH) },
        (_, n) => `${seed} ${b * BATCH + n}`,
      ),
    })),
  );
}

/** Every worker gets a new piece of work as soon as it is done with the last one. */
async function playAll(code, threads, jobs, done) {
  const count = Math.min(threads, jobs.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { code } });
      try {
        for (let job = jobs.pop(); job; job = jobs.pop()) {
          done(
            await new Promise((resolve, reject) => {
              worker.removeAllListeners();
              worker.once('message', resolve);
              worker.once('error', reject);
              worker.postMessage(job);
            }),
          );
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
}

/* -------------------------------------------------------------------- gifts */

async function measureGifts(code, { rounds, seed, threads, only, json }) {
  const { giftCases, effectOf } = await import(asModule(code));
  const cases = giftCases().filter(({ name }) => name.includes(only));
  if (!cases.length) fail(`no gift is called "${only}"`);
  // Most cases are compared with the same fights.
  const setups = new Map(cases.flatMap((one) => [one.without, one.with]).map((s) => [s.key, s]));
  const played = new Map([...setups.keys()].map((key) => [key, []]));
  const jobs = [...setups.values()].flatMap((setup) =>
    Array.from({ length: rounds }, (_, round) => ({ setup, round, seed: `${seed} ${round}` })),
  );
  await playAll(code, threads, jobs, ({ setup, round, fights }) => {
    played.get(setup.key)[round] = fights;
  });
  const rows = cases.map(({ name, without, with: having }) => ({
    name,
    ...effectOf(played.get(without.key).flat(), played.get(having.key).flat()),
  }));
  if (json) return rows.forEach((row) => console.log(JSON.stringify(row)));
  console.log(`${rounds} x 40 fights, seeds "${seed}"; percent, with standard error\n`);
  const cell = (value, error) => `${value.toFixed(1)} +-${error.toFixed(1)}`.padStart(15);
  console.log(`${' '.repeat(32)}${'deals more'.padStart(15)}${'loses less'.padStart(15)}  effect`);
  for (const row of rows) {
    const { name, dealtMore, dealtError, lostLess, lostError, effect } = row;
    const line = name.padEnd(32) + cell(dealtMore, dealtError) + cell(lostLess, lostError);
    console.log(line + effect.toFixed(1).padStart(8));
  }
}

/* ------------------------------------------------------------------ results */

function summary({ species, bot, rooms }, runs) {
  const add = (into, from) => {
    for (const [name, value] of Object.entries(from)) into[name] = (into[name] ?? 0) + value;
  };
  const taken = {};
  const warnings = {};
  let won = 0;
  let endless = 0;
  let played = 0;
  let ticks = 0;
  const lostIn = {};
  for (const run of runs) {
    const last = run.at(-1);
    if (last.outcome === 'cleared') won++;
    else if (last.outcome === 'running') endless++;
    else lostIn[last.room] = (lostIn[last.room] ?? 0) + 1;
    for (const room of run) {
      played++;
      ticks += room.ticks;
      add(taken, room.taken);
      add(warnings, room.warnings);
    }
  }
  const perRoom = (sums) =>
    Object.fromEntries(
      Object.entries(sums).map(([name, sum]) => [name, +(sum / played).toFixed(1)]),
    );
  return {
    species,
    bot,
    runs: runs.length,
    rooms: rooms.length,
    winPct: +((100 * won) / runs.length).toFixed(1),
    endless,
    secondsPerRoom: +(ticks / 60 / played).toFixed(1),
    lostIn,
    takenPerRoom: perRoom(taken),
    warningsPerRoom: perRoom(warnings),
  };
}

function print(rows, { rooms, kind, seed, late }, seconds) {
  const list = (sums) =>
    Object.entries(sums)
      .sort(([, a], [, b]) => b - a)
      .map(([name, value]) => `${name} ${value}`)
      .join(', ');
  const bots = late === undefined ? '' : `, simple bot leaves ${late} ticks before the end`;
  console.log(
    `${kind} rooms ${rooms[0]} to ${rooms.at(-1)}, HP carried over, no boons, seeds "${seed}"${bots}\n`,
  );
  for (const row of rows) {
    // The error of a share of so many runs.
    const p = row.winPct / 100;
    const error = (100 * Math.sqrt((p * (1 - p)) / row.runs)).toFixed(1);
    console.log(
      `${row.bot} bot, kit ${row.species}: won ${row.winPct} % (+-${error}) of ${row.runs}, ` +
        `${row.secondsPerRoom} s per room${row.endless ? `, ${row.endless} WITHOUT AN END` : ''}`,
    );
    console.log(`  lost in room: ${list(row.lostIn) || 'none'}`);
    console.log(`  HP lost per room: ${list(row.takenPerRoom) || 'none'}`);
    console.log(`  warnings per room: ${list(row.warningsPerRoom)}`);
  }
  console.log(`\n${seconds.toFixed(1)} s`);
}
