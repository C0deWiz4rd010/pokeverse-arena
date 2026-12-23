/** Cleaning and choosing the Pokédex texts of the CSV export (tools/gen-dex-texts.mjs). */

/** Lengths that read well on a card. */
const MIN = 60;
const MAX = 220;

/** Words the games print in capitals on purpose. */
const ACRONYMS = new Set(['DNA', 'DNS', 'UV', 'KP', 'AP', 'III', 'PSI', 'GPS']);

/** One flavor text as a single line, without the line breaking of the games' text boxes. */
export function cleanText(raw, lang) {
  let text = raw
    // A soft hyphen only marks where a word was broken.
    .replace(/\u00ad\s*/g, '')
    .replace(/POKé(?=MON)/g, 'POKÉ')
    .replace(/POKÉMON/g, 'Pokémon');
  if (lang === 'de') {
    // "sei-\nnem" and even "sei- nem" are hyphenation; "hin- und her" keeps hyphen and space.
    text = text
      .replace(/(\p{L})-\s+(?=(?:und|oder|bzw|wie|als|sowie|noch|bis)\b)/gu, '$1- ')
      .replace(/(\p{Ll})-\s+(?!(?:und|oder|bzw|wie|als|sowie|noch|bis)\b)(?=\p{Ll})/gu, '$1');
  }
  // What is left ending in a hyphen is a real compound ("well-\ndeveloped", "boiled- down"),
  // unless a conjunction follows ("hin- und her").
  return text
    .replace(/(\p{L})-\s+(?!(?:and|or|und|oder|bzw|wie|als|sowie|noch|bis)\b)(?=\p{L})/gu, '$1-')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Old games shout names ("BULBASAUR"); newer entries do not. */
export const isClean = (text) =>
  (text.match(/\p{Lu}{3,}/gu) ?? []).every((word) => ACRONYMS.has(word));

/**
 * The entry to show: clean before shouting, then the longest within MIN..MAX, else the longest
 * shorter one, else the shortest longer one. Ties go to the newer game.
 * `entries` are `{ version, text }` with cleaned texts.
 */
export function pickText(entries) {
  const rank = ({ text }) =>
    (isClean(text) ? 0 : 3) + (text.length > MAX ? 2 : text.length < MIN ? 1 : 0);
  const [best] = [...entries].sort((a, b) => {
    const tier = rank(a) - rank(b);
    if (tier) return tier;
    const length =
      a.text.length > MAX ? a.text.length - b.text.length : b.text.length - a.text.length;
    return length || b.version - a.version;
  });
  return best?.text ?? '';
}
