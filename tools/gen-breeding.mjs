/**
 * Builds public/data/breeding.json: which moves children inherit in the Hatchery
 * (core/api/breeding-data.ts; the rules are in docs/hatchery-contract.md, section 8).
 *
 *   moves   [id, slug] of every egg move; the lists below hold positions in this one
 *   ids     dex numbers of the lines: of every family the first stage that can lay eggs
 *   egg     per line: egg moves of the stage and of the babies before it, which is where PokéAPI
 *           files them, without the moves that the stage learns by level anyway
 *   level   per line: moves it learns by level that are an egg move of any line
 *
 * It is the union of the main games from Gen VI to Scarlet and Violet with their add-ons. Only the
 * newest game would leave most chains out. Let's Go, Legends and Champions have rules of their own.
 *
 * Source: PokéAPI's public CSV exports (pokemon_moves.csv has 11 MB) and public/data/traits.json.
 * Run after traits.json has changed:  node tools/gen-breeding.mjs
 * Offline: pass local copies in this order — pokemon_moves.csv pokemon_move_methods.csv
 * version_groups.csv moves.csv
 */
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { csvColumns } from './lib/csv.mjs';
import { writeData } from './lib/data.mjs';

const GAMES = [
  'x-y',
  'omega-ruby-alpha-sapphire',
  'sun-moon',
  'ultra-sun-ultra-moon',
  'sword-shield',
  'the-isle-of-armor',
  'the-crown-tundra',
  'brilliant-diamond-shining-pearl',
  'scarlet-violet',
  'the-teal-mask',
  'the-indigo-disk',
];
const MAX_GZIP = 18_000;
/** What the rules were tuned with. A bigger change needs a new look at the balance. */
const EXPECTED = { lines: 418, moves: 442, 'egg entries': 3576, 'level entries': 5096 };
const TOLERANCE = 0.03;

const LEGENDARY = 1;
const MYTHICAL = 2;

const fail = (why) => {
  throw new Error(`gen-breeding: ${why}`);
};

const [learnRows, methodRows, groupRows, moveRows] = await Promise.all([
  csvColumns('pokemon_moves.csv', process.argv[2], [
    'pokemon_id',
    'version_group_id',
    'move_id',
    'pokemon_move_method_id',
  ]),
  csvColumns('pokemon_move_methods.csv', process.argv[3], ['id', 'identifier']),
  csvColumns('version_groups.csv', process.argv[4], ['id', 'identifier']),
  csvColumns('moves.csv', process.argv[5], ['id', 'identifier']),
]);
const traits = JSON.parse(
  await readFile(new URL('../public/data/traits.json', import.meta.url), 'utf8'),
);

/* ---------------------------------------------------------------------- lines */

const groupsOf = (dex) => traits.egg[dex - 1].map((i) => traits.eggGroups[i]);
const breeds = (dex) => !groupsOf(dex).some((group) => group === 'no-eggs' || group === 'ditto');

/** The species itself and what it evolves from, back to the baby. */
function familyOf(dex) {
  const family = [];
  for (let at = dex; at; at = traits.from[at - 1]) family.push(at);
  return family;
}

/** Families go by their first stage with eggs: Pikachu, not Pichu. */
const lines = [
  ...new Set(
    traits.names
      .map((_, i) => i + 1)
      .filter(breeds)
      .map((dex) => familyOf(dex).filter(breeds).at(-1)),
  ),
]
  .filter((dex) => !(traits.flags[dex - 1] & (LEGENDARY | MYTHICAL)))
  .sort((a, b) => a - b);

/* ------------------------------------------------------------------ learnsets */

const idOf = (rows, slug, what) =>
  rows.find(([, name]) => name === slug)?.[0] ?? fail(`unknown ${what} "${slug}"`);
const games = new Set(GAMES.map((slug) => idOf(groupRows, slug, 'game')));
const levelUp = idOf(methodRows, 'level-up', 'way to learn');
const egg = idOf(methodRows, 'egg', 'way to learn');

/** dex number → move ids. The first form of a species has the same id as the species. */
const learnt = { [levelUp]: new Map(), [egg]: new Map() };
for (const [pokemon, game, move, method] of learnRows) {
  if (!games.has(game) || !(method in learnt)) continue;
  const dex = Number(pokemon);
  if (!learnt[method].has(dex)) learnt[method].set(dex, new Set());
  learnt[method].get(dex).add(Number(move));
}

const byNumber = (ids) => [...ids].sort((a, b) => a - b);
const levelOf = (dex) => learnt[levelUp].get(dex) ?? new Set();
const eggMoves = lines.map((dex) => {
  const inherited = familyOf(dex).flatMap((stage) => [...(learnt[egg].get(stage) ?? [])]);
  return byNumber(new Set(inherited).difference(levelOf(dex)));
});
const special = byNumber(new Set(eggMoves.flat()));
const position = new Map(special.map((id, i) => [id, i]));
const levelMoves = lines.map((dex) => byNumber(levelOf(dex)).filter((id) => position.has(id)));

/* -------------------------------------------------------------- check, write */

const slugs = new Map(moveRows.map(([id, slug]) => [Number(id), slug]));
const positions = (lists) => lists.map((ids) => ids.map((id) => position.get(id)));
const file = {
  v: 1,
  moves: special.map((id) => [id, slugs.get(id) || fail(`move ${id} has no name`)]),
  ids: lines,
  egg: positions(eggMoves),
  level: positions(levelMoves),
};

const counts = {
  lines: lines.length,
  moves: special.length,
  'egg entries': eggMoves.flat().length,
  'level entries': levelMoves.flat().length,
};
for (const [what, expected] of Object.entries(EXPECTED)) {
  if (Math.abs(counts[what] - expected) > expected * TOLERANCE) {
    fail(`${counts[what]} ${what}, about ${expected} expected: check the balance of the Hatchery`);
  }
}
const size = gzipSync(JSON.stringify(file), { level: 9 }).length;
if (size > MAX_GZIP) fail(`${size} bytes gzip, at most ${MAX_GZIP} are allowed`);

await writeData('breeding.json', file);
console.table({ ...counts, 'lines without egg moves': eggMoves.filter((m) => !m.length).length });
