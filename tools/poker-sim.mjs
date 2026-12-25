/**
 * Plays whole runs of Dex Poker without a browser and says whether the numbers still make a good
 * game: it checks the bands of docs/poker-contract.md, section 10, and prints the tables of sections
 * 2.5, 2.7, 2.8 and 2.9. The players are in src/testing/poker-bot.ts.
 *
 *   node tools/poker-sim.mjs --table win --runs 3000 --seed report
 *
 *   --table NAME   win      the sensible player: wins per deck, losses per round, combos, hands
 *                  players  the others: never or always swapping, one-sided shops, child, button
 *                  cards    whether each deck needs new cards: the sensible player against one who
 *                           never buys any, with all charms and with those open at first
 *                  charms   2.5: what each charm changes when a run starts with it
 *                  bosses   2.7: each deck against each last boss it can meet
 *                  decks    2.8: all charms open, or only those open when the deck opens
 *                  stakes   2.9: stakes 1 to 8 (--player optimizer for its numbers, slow)
 *                  saves    whether every state of real runs loads again, on stakes 1 and 8
 *   --runs N       runs per deck, for bosses per deck and boss, for charms per deck and charm (300)
 *   --seed TEXT    beginning of every seed (sim)
 *   --only LIST    only these charms, bosses, stakes or players, like prism-scale,life-orb
 *   --player ID    who plays the stakes (sensible)
 *   --threads N    worker threads, 1 to 12 (4)
 *   --json         one line of JSON per row instead of a table
 *
 * Numbers after +- are standard errors in points. Tune with one --seed and report the numbers of
 * another one: whoever tunes until one sample looks right has fitted the game to that sample. The
 * bands are made for 3000 runs per deck (players and cards 1000, charms 500, bosses 600); fewer runs
 * can break one by bad luck.
 *
 * The rules are bundled in memory with esbuild, which Angular brings along: plain Node cannot load
 * them, because game code imports without file extensions. The same options always give the same
 * numbers, however many threads there are.
 */
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const MAX_THREADS = 12;
/** Runs per piece of work. */
const BATCH = 25;
const ROUNDS = 15;
/** "From round 4 on" all four features count. */
const ALL_FEATURES_FROM = 4;

/* ------------------------------------------------------------------ worker */

async function work() {
  const { PLAYERS, bossAt, loadsAgain, parseTraits, playPoker, slugsOf } = await import(
    asModule(workerData.code)
  );
  const traits = parseTraits(workerData.traits);

  const playOne = ({ deck, player, setup, saves }, seed) => {
    const saved = { states: 0, lost: 0 };
    const watch = (state) => {
      saved.states += 1;
      if (!loadsAgain(state)) saved.lost += 1;
    };
    const points = [];
    const counts = {};
    let counted = 0;
    const onHand = (score, round) => {
      const size = Math.max(0, ...score.counted.map((combo) => combo.size));
      points.push([round, score.points, size, score.luck]);
      if (round < ALL_FEATURES_FROM) return;
      counted += 1;
      // The Scope Lens adds a third combo, but the question is which two carry the hand.
      for (const { feature } of score.counted.slice(0, 2))
        counts[feature] = (counts[feature] ?? 0) + 1;
    };
    const { state, hands, swaps } = playPoker(seed, deck, traits, PLAYERS[player], {
      ...setup,
      onHand,
      ...(saves && { watch }),
    });
    const mons = state.deck.map((id) => traits[id - 1]);
    return {
      won: state.won,
      cleared: state.cleared,
      boss: bossAt(seed, deck, state.round),
      hands,
      swaps,
      score: state.score,
      best: state.bestHand,
      cards: mons.length,
      pure: mons[0].types.some((type) => mons.every((mon) => slugsOf(mon, 'type').includes(type))),
      points,
      counts,
      counted,
      saved,
    };
  };
  parentPort.on('message', ({ group, from, seeds }) =>
    parentPort.postMessage({ group, from, runs: seeds.map((seed) => playOne(group, seed)) }),
  );
}

function asModule(code) {
  return `data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
}

/* -------------------------------------------------------------------- main */

async function main() {
  const options = readOptions(process.argv.slice(2));
  const started = performance.now();
  const code = await bundle();
  const game = await import(asModule(code));
  const { groups, print } = TABLES[options.table](game, options);
  if (!groups.length) fail(`nothing in this table is called ${options.only.join(', ')}`);
  await playAll(code, options.threads, groups);
  const rows = print(options.json ? () => {} : console.log);
  if (options.json) for (const row of rows) console.log(JSON.stringify(row));
  else
    console.log(
      `\nseeds "${options.seed}", ${((performance.now() - started) / 1000).toFixed(1)} s`,
    );
}

function fail(message) {
  console.error(`poker-sim: ${message}`);
  process.exit(1);
}

function readOptions(args) {
  const given = {
    table: 'win',
    runs: '300',
    seed: 'sim',
    only: '',
    player: 'sensible',
    threads: '4',
    json: false,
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
  return {
    table: oneOf('table', Object.keys(TABLES)),
    runs: whole('runs', 2, 1_000_000),
    seed: given.seed,
    only: given.only ? given.only.split(',') : [],
    player: oneOf('player', ['sensible', 'optimizer', 'button', 'child']),
    threads: whole('threads', 1, MAX_THREADS),
    json: given.json,
  };
}

/** The rules and the players as one module, never written to disk. */
async function bundle() {
  const result = await build({
    stdin: {
      contents: `export { PLAYERS, loadsAgain, playPoker } from './src/testing/poker-bot';
export { parseTraits } from './src/app/core/api/trait-index';
export { slugsOf } from './src/app/game/modes/trait-words';
export { BOSS_IDS, bossAt, bossOf, NEVER_LAST } from './src/app/game/modes/poker/bosses';
export { CHARM_IDS, openCharms } from './src/app/game/modes/poker/charms';
export { DECKS, DECK_IDS } from './src/app/game/modes/poker/decks';
export { targetOf } from './src/app/game/modes/poker/targets';`,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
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

/** Runs with the same deck, player and setup; `runs` is filled by {@link playAll}. */
const groupOf = (label, deck, player, setup, seeds) => ({
  label,
  deck,
  player,
  setup,
  seeds,
  runs: [],
});

const seedsOf = ({ seed, runs }) => Array.from({ length: runs }, (_, n) => `${seed} ${n}`);

/** Every worker gets a new piece of work as soon as it is done with the last one. */
async function playAll(code, threads, groups) {
  const traits = JSON.parse(
    readFileSync(new URL('../public/data/traits.json', import.meta.url), 'utf8'),
  );
  const jobs = groups.flatMap(({ seeds, deck, player, setup, saves }, g) =>
    Array.from({ length: Math.ceil(seeds.length / BATCH) }, (_, b) => ({
      group: { g, deck, player, setup, saves },
      from: b * BATCH,
      seeds: seeds.slice(b * BATCH, (b + 1) * BATCH),
    })),
  );
  await Promise.all(
    Array.from({ length: Math.min(threads, jobs.length) }, async () => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { code, traits } });
      try {
        for (let job = jobs.pop(); job; job = jobs.pop()) {
          const { group, from, runs } = await new Promise((resolve, reject) => {
            worker.removeAllListeners();
            worker.once('message', resolve);
            worker.once('error', reject);
            worker.postMessage(job);
          });
          // In the order of the seeds, so that two groups can be compared run by run.
          runs.forEach((run, i) => (groups[group.g].runs[from + i] = run));
        }
      } finally {
        await worker.terminate();
      }
    }),
  );
}

/* ----------------------------------------------------------------- numbers */

const meanOf = (numbers) => numbers.reduce((sum, n) => sum + n, 0) / numbers.length;
const pct = (runs, hit) => 100 * meanOf(runs.map((run) => Number(hit(run))));
const wins = (runs) => pct(runs, ({ won }) => won);
const reachesFive = (runs) => pct(runs, ({ cleared }) => cleared >= 5);
/** The standard error of a share in percent. */
const errorOf = (share, runs) => Math.sqrt((share * (100 - share)) / runs.length);
const median = (numbers) => [...numbers].sort((a, b) => a - b)[numbers.length >> 1];

/** The error of a mean of decks, each played equally often. */
const meanError = (perDeck, of) =>
  Math.hypot(...perDeck.map((runs) => errorOf(of(runs), runs))) / perDeck.length;

const show = (value, error) =>
  value.toFixed(1) + (error === undefined ? '' : ` +-${error.toFixed(1)}`);

/** One band of section 10: both ends belong to it. */
function band(log, name, values, least, most) {
  const all = [values].flat();
  const isOk = all.every((value) => value >= least && value <= most);
  const list = all.length > 6 ? `${show(Math.min(...all))} to ${show(Math.max(...all))}` : null;
  log(
    `${isOk ? 'ok   ' : 'FAILS'} ${name}: ${list ?? all.map((v) => show(v)).join(', ')} ` +
      `(band ${least} to ${most})`,
  );
  return isOk;
}

/* ------------------------------------------------------------------ tables */

const TABLES = {
  win(game, options) {
    const groups = game.DECK_IDS.map((deck) =>
      groupOf(deck, deck, 'sensible', {}, seedsOf(options)),
    );
    return { groups, print: (log) => printWins(log, groups) };
  },

  players(game, options) {
    const ids = ['never', 'always', 'onlyCharms', 'onlyCards', 'noRelease', 'child', 'button'];
    const players = ids.filter((id) => !options.only.length || options.only.includes(id));
    const groups = players.flatMap((player) =>
      game.DECK_IDS.map((deck) => groupOf(player, deck, player, {}, seedsOf(options))),
    );
    return { groups, print: (log) => printPlayers(log, groups, players) };
  },

  cards(game, options) {
    const { DECKS, DECK_IDS } = game;
    const groups = DECK_IDS.flatMap((deck) =>
      [{}, { pool: DECKS[deck].open }].flatMap((setup) =>
        ['sensible', 'noCards'].map((player) =>
          groupOf(player, deck, player, setup, seedsOf(options)),
        ),
      ),
    );
    return { groups, print: (log) => printCards(log, groups, DECK_IDS) };
  },

  charms(game, options) {
    const charms = game.CHARM_IDS.filter((id) => isAsked(options, id));
    const marks = [4, 6, 8].filter((n) => isAsked(options, `+${n} Marks`));
    if (!charms.length && !marks.length) return { groups: [] };
    const setups = [
      ['no charm', {}],
      ...charms.map((id) => [id, { charms: [id] }]),
      ...marks.map((n) => [`+${n} Marks`, { marks: n }]),
    ];
    const groups = setups.flatMap(([label, setup]) =>
      game.DECK_IDS.map((deck) => groupOf(label, deck, 'sensible', setup, seedsOf(options))),
    );
    return { groups, print: (log) => printCharms(log, groups, game.DECK_IDS.length) };
  },

  bosses(game, options) {
    const { BOSS_IDS, DECK_IDS, NEVER_LAST, bossAt, bossOf } = game;
    const lasts = BOSS_IDS.filter((id) => bossOf(id).last && isAsked(options, id));
    const groups = lasts.flatMap((boss) =>
      DECK_IDS.filter((deck) => !NEVER_LAST[deck]?.includes(boss)).map((deck) => {
        // The seed decides the bosses, so only seeds with this last boss are played.
        const seeds = [];
        for (let n = 0; seeds.length < options.runs; n++) {
          const seed = `${options.seed} ${n}`;
          if (bossAt(seed, deck, ROUNDS) === boss) seeds.push(seed);
        }
        return groupOf(boss, deck, 'sensible', {}, seeds);
      }),
    );
    return { groups, print: (log) => printBosses(log, groups, lasts) };
  },

  decks(game, options) {
    const { DECKS, DECK_IDS } = game;
    const groups = DECK_IDS.flatMap((deck) => [
      groupOf('all', deck, 'sensible', {}, seedsOf(options)),
      groupOf('open', deck, 'sensible', { pool: DECKS[deck].open }, seedsOf(options)),
    ]);
    return { groups, print: (log) => printDecks(log, groups, game) };
  },

  stakes(game, options) {
    const stakes = [1, 2, 3, 4, 5, 6, 7, 8].filter((n) => isAsked(options, String(n)));
    const groups = stakes.flatMap((stake) =>
      game.DECK_IDS.map((deck) =>
        groupOf(stake, deck, options.player, { stake }, seedsOf(options)),
      ),
    );
    return { groups, print: (log) => printStakes(log, groups, stakes, game) };
  },

  saves(game, options) {
    const groups = [1, 8].flatMap((stake) =>
      game.DECK_IDS.map((deck) => ({
        ...groupOf(stake, deck, 'sensible', { stake }, seedsOf(options)),
        saves: true,
      })),
    );
    return { groups, print: (log) => printSaves(log, groups) };
  },
};

const isAsked = ({ only }, name) => !only.length || only.includes(name);

function printWins(log, groups) {
  const perDeck = groups.map(({ runs }) => runs);
  const all = perDeck.flat();
  const rates = perDeck.map(wins);
  log('win rate per deck, sensible player');
  const rows = groups.map(({ deck, runs }, i) => {
    const error = errorOf(rates[i], runs);
    log(`  ${deck.padEnd(8)} ${show(rates[i], error)}`);
    return { deck, win: rates[i], error };
  });
  log(`  mean     ${show(meanOf(rates), meanError(perDeck, wins))}`);

  const losses = Array.from({ length: ROUNDS }, (_, i) =>
    pct(
      all.filter(({ cleared }) => cleared >= i),
      ({ cleared }) => cleared === i,
    ),
  );
  log(`lost per round, of the runs that reach it\n  ${losses.map((v) => v.toFixed(1)).join(' ')}`);

  const counted = all.reduce((sum, run) => sum + run.counted, 0);
  const shares = ['color', 'type', 'shape', 'egg'].map(
    (feature) => (100 * all.reduce((sum, { counts }) => sum + (counts[feature] ?? 0), 0)) / counted,
  );
  const hands = meanOf(all.map((run) => run.hands));
  const swaps = meanOf(all.map((run) => run.swaps));
  log(`color, type, shape, egg group count\n  ${shares.map((v) => show(v)).join(', ')} % of hands`);
  log(`hands and swaps per run\n  ${show(hands)} + ${show(swaps)}`);

  const played = all.flatMap(({ points }) => points);
  const stages = [0, 1, 2, 3, 4].map((s) => played.filter(([r]) => Math.floor((r - 1) / 3) === s));
  log(
    `median points of a hand, stages 1 to 5\n  ${stages.map((h) => median(h.map((x) => x[1]))).join(' / ')}`,
  );
  log(`five of a kind\n  ${stages.map((h) => pct(h, (x) => x[2] >= 5).toFixed(0)).join(' / ')} %`);
  log(
    `luck of all charms together\n  ${stages.map((h) => meanOf(h.map((x) => x[3])).toFixed(0)).join(' / ')} %`,
  );
  const won = all.filter((run) => run.won);
  log(
    `best hand ${Math.max(...all.map((run) => run.best))}, 5000 points in ` +
      `${show(pct(all, ({ best }) => best >= 5000))} % of runs; of won runs ` +
      `${show(pct(won, ({ score }) => score > 9999))} % end above 9,999 and ` +
      `${show(pct(won, ({ pure }) => pure))} % share a type; median deck ` +
      `${median(won.map(({ cards }) => cards))} cards, highest score ` +
      `${Math.max(...all.map(({ score }) => score))}\n`,
  );

  band(log, 'win rate of every deck', rates, 40, 60);
  band(log, 'best deck minus worst', Math.max(...rates) - Math.min(...rates), 0, 14);
  band(log, 'lost in rounds 1 to 5', losses.slice(0, 5), 0, 1);
  band(log, 'lost in any round', losses, 0, 25);
  band(log, 'share of each feature', shares, 20, 75);
  band(log, 'hands and swaps', hands + swaps, 45, 70);
  return [...rows, { losses, shares, hands, swaps }];
}

/** What a player has to reach, as a mean of the decks and with each of them; others are only shown. */
const PLAYER_BANDS = {
  never: ['wins', wins, 0, 25, 0],
  always: ['wins', wins, 0, 45, 0],
  onlyCharms: ['wins', wins, 0, 5, 0],
  onlyCards: ['wins', wins, 0, 5, 0],
  child: ['reaches round 5', reachesFive, 25, 100, 15],
  button: ['reaches round 5', reachesFive, 85, 100, 70],
};

function printPlayers(log, groups, players) {
  const rows = players.map((player) => {
    const perDeck = groups.filter(({ label }) => label === player).map(({ runs }) => runs);
    const line = (of) => {
      const list = perDeck.map((runs) => of(runs).toFixed(0).padStart(3)).join(' ');
      return `${list}  mean ${show(meanOf(perDeck.map(of)), meanError(perDeck, of))}`;
    };
    log(`${player.padEnd(10)} wins ${line(wins)}\n${' '.repeat(10)} 5 rounds ${line(reachesFive)}`);
    return { player, wins: perDeck.map(wins), five: perDeck.map(reachesFive) };
  });
  log('');
  for (const { player, ...row } of rows) {
    if (!PLAYER_BANDS[player]) continue;
    const [name, of, least, most, each] = PLAYER_BANDS[player];
    const values = of === wins ? row.wins : row.five;
    band(log, `${player} ${name}, mean`, meanOf(values), least, most);
    if (each) band(log, `${player} ${name}, every deck`, values, each, 100);
  }
  return rows;
}

/** How many points more often runs are won than the `base` with the same seeds. */
function gainOver(base, runs) {
  // Run by run, so the error is that of the differences.
  const change = runs.map((run, i) => 100 * (Number(run.won) - Number(base[i].won)));
  const gain = meanOf(change);
  const spread = meanOf(change.map((v) => (v - gain) ** 2));
  return { gain, error: Math.sqrt(spread / change.length) };
}

const signed = ({ gain, error }) => `${gain < 0 ? '' : '+'}${show(gain, error)}`;

function printCards(log, groups, decks) {
  log('wins of the sensible player, and the change in points without buying cards');
  const rows = decks.map((deck, d) => {
    const [all, allLess, open, openLess] = groups.slice(d * 4, d * 4 + 4).map(({ runs }) => runs);
    const row = { deck, all: gainOver(all, allLess), open: gainOver(open, openLess) };
    log(
      `  ${deck.padEnd(8)} all charms ${show(wins(all))}, ${signed(row.all)}   ` +
        `open ones ${show(wins(open))}, ${signed(row.open)}`,
    );
    return row;
  });
  log('');
  const gains = rows.flatMap(({ all, open }) => [all.gain, open.gain]);
  // Not 0: with Sky and its first charms cards are worth just their price, so chance decides the sign.
  band(log, 'never buying a card, every deck', gains, -100, 5);
  return rows;
}

function printCharms(log, groups, decks) {
  const resultsOf = (n) => groups.slice(n * decks, (n + 1) * decks).flatMap(({ runs }) => runs);
  const base = resultsOf(0);
  log(`without a charm ${show(wins(base), errorOf(wins(base), base))} % wins; change in points\n`);
  const rows = [];
  for (let n = 1; n * decks < groups.length; n++)
    rows.push({ name: groups[n * decks].label, ...gainOver(base, resultsOf(n)) });
  for (const row of rows) log(`  ${row.name.padEnd(14)} ${signed(row)}`);
  log('');
  const gains = rows.filter(({ name }) => !name.startsWith('+')).map(({ gain }) => gain);
  if (gains.length) band(log, 'each charm', gains, -2, 14);
  return rows;
}

function printBosses(log, groups, lasts) {
  const rows = lasts.map((boss) => {
    const own = groups.filter(({ label }) => label === boss);
    const there = own.flatMap(({ runs }) => runs).filter(({ cleared }) => cleared >= ROUNDS - 1);
    const lost = pct(there, ({ won }) => !won);
    const list = own.map(({ deck, runs }) => `${deck} ${wins(runs).toFixed(0)}`);
    log(`${boss.padEnd(8)} lost ${show(lost, errorOf(lost, there))} %   wins ${list.join(', ')}`);
    return { boss, lost, wins: Object.fromEntries(own.map((g) => [g.deck, wins(g.runs)])) };
  });
  log('');
  const rates = groups.map(({ runs }) => wins(runs));
  band(log, 'every deck with every last boss', rates, 20, 75);
  return rows;
}

function printDecks(log, groups, { DECKS, DECK_IDS, openCharms }) {
  return DECK_IDS.map((deck) => {
    const [all, open] = groups.filter((group) => group.deck === deck).map(({ runs }) => runs);
    const from = DECKS[deck].open;
    log(
      `${deck.padEnd(8)} from ${String(from).padStart(2)} rounds, ` +
        `${openCharms(from).length} charms: all ${show(wins(all), errorOf(wins(all), all))}, ` +
        `open ${show(wins(open), errorOf(wins(open), open))}`,
    );
    return { deck, all: wins(all), open: wins(open) };
  });
}

function printStakes(log, groups, stakes, { targetOf }) {
  return stakes.map((stake) => {
    const perDeck = groups.filter(({ label }) => label === stake).map(({ runs }) => runs);
    const rate = meanOf(perDeck.map(wins));
    log(
      `stake ${stake}: ${show(rate, meanError(perDeck, wins))} % wins, last targets ` +
        [13, 14, 15].map((round) => targetOf(round, stake)).join(', '),
    );
    return { stake, win: rate, decks: perDeck.map(wins) };
  });
}

function printSaves(log, groups) {
  const saved = groups.flatMap(({ runs }) => runs.map((run) => run.saved));
  const sum = (of) => saved.reduce((total, one) => total + of(one), 0);
  const [states, lost] = [sum((one) => one.states), sum((one) => one.lost)];
  log(`${lost ? 'FAILS' : 'ok   '} ${lost} of ${states} states do not load again`);
  return [{ states, lost }];
}

// Last, because the tables are constants of this file.
if (isMainThread) await main();
else await work();
