/** Names and backdrops of the Safari areas: what the encounter data does not say well enough. */

const CAVE_WORDS = [
  'cave',
  'caves',
  'cavern',
  'tunnel',
  'mine',
  'chasm',
  'room',
  'passage',
  'grotto',
];
const OUTSIDE_WORDS = ['outside', 'exterior', 'forest'];
/** Caves whose slug does not say so. */
const CAVE_PLACES = [
  'seafoam-islands',
  'whirl-islands',
  'mt-mortar',
  'mt-silver',
  'mt-coronet',
  'ravaged-path',
  'stark-mountain',
  'twist-mountain',
  'reversal-mountain',
  'oreburgh-gate',
  'underground-ruins',
  'tanoby-ruins',
];
/** The outside of Stark Mountain, which has no area slug that says so. */
const FIELD_AREAS = [57];

/** Which backdrop an area gets: 'cave' or 'field'. The area counts before the place it is in. */
export function placeOf(id, areaSlug, placeSlug) {
  const has = (slug, words) => slug.split('-').some((part) => words.includes(part));
  if (has(areaSlug, CAVE_WORDS)) return 'cave';
  if (areaSlug === 'top' || has(areaSlug, OUTSIDE_WORDS) || FIELD_AREAS.includes(id)) {
    return 'field';
  }
  return has(placeSlug, CAVE_WORDS) ||
    placeSlug.includes('victory-road') ||
    CAVE_PLACES.includes(placeSlug)
    ? 'cave'
    : 'field';
}

/** By area id: names that are half translated, wrong or only make sense to a data collector. */
const CORRECTIONS = {
  11: { en: 'Mount Coronet (1F, near Route 207)', de: 'Kraterberg (EG, bei Route 207)' },
  21: { en: 'Mount Coronet (1F, near Route 216)', de: 'Kraterberg (EG, bei Route 216)' },
  22: { en: 'Mount Coronet (1F, near Route 211)', de: 'Kraterberg (EG, bei Route 211)' },
  119: { en: 'Iron Island', de: 'Eiseninsel' },
  254: { de: 'Dunkelhöhle (Eingang bei Ebenholz City)' },
  264: { en: 'Mount Silver (1F, upper part)', de: 'Silberberg (EG, oben)' },
  267: { en: 'Route 47 (inside the cave)', de: 'Route 47 (in der Höhle)' },
  345: { de: 'Safari-Zone (Mitte)' },
  429: { en: 'Safari Zone (northwest)', de: 'Safari-Zone (Nordwesten)' },
  431: { en: 'Safari Zone (southwest)', de: 'Safari-Zone (Südwesten)' },
  435: { en: 'Safari Zone (southern expansion)', de: 'Safari-Zone (südliche Erweiterung)' },
  436: { en: 'Safari Zone (northern expansion)', de: 'Safari-Zone (nördliche Erweiterung)' },
  595: { de: 'Drachenstiege (außen)' },
  641: { en: 'Challenger’s Cave (B1F)' },
  642: { en: 'Challenger’s Cave (B2F)' },
  693: { de: 'Alter Fluchtweg (Eingang beim Alten Palast)' },
  747: { en: 'Pokémon Village' },
  1060: { de: 'Route 15' },
  // Galar has no German area names: without these a child reads "Route 9 (1)", "(2)", "(3)".
  844: { de: 'Route 2' },
  1366: { de: 'Route 2 (am See)' },
  845: { de: 'Route 3 (Osten)' },
  851: { de: 'Route 8' },
  852: { de: 'Route 8 (im Schnee)' },
  853: { de: 'Route 9' },
  854: { de: 'Route 9 (Bucht bei Circhester)' },
  855: { de: 'Route 9 (vor Spikeford)' },
  856: { de: 'Route 10' },
  857: { de: 'Route 10 (am Bahnhof)' },
  1369: { de: 'Schlummerwald (tief im Wald)' },
};

/** Words that show that a German name was never translated. */
const ENGLISH_LEFT =
  /\b(outside|inside|entrance|exterior|floor|top|room|main|area|unknown|B?\d+F)\b/i;

/** "Unknown area 53" says nothing: then the place gives the name. */
const known = (name) => (name && !/unknown|unbekannt/i.test(name) ? name : undefined);

/** PokéAPI calls some routes "Road 207". "Victory Road 1" is a name and stays. */
const asRoute = (name) => name.replace(/\b(?<!Victory )Road (?=\d)/g, 'Route ');

/** Equal names get "(1)", "(2)" in the order of the list. */
function numbered(names) {
  const seen = new Map();
  return names.map((name) => {
    if (names.indexOf(name) === names.lastIndexOf(name)) return name;
    seen.set(name, (seen.get(name) ?? 0) + 1);
    return `${name} (${seen.get(name)})`;
  });
}

/** The names of all areas of a region, `{ en, de }` each, both filled and none of them twice. */
export function areaNames(areas) {
  const pick = (language) =>
    areas.map(({ id, names }) => {
      const name =
        CORRECTIONS[id]?.[language] ?? known(names.area[language]) ?? known(names.place[language]);
      if (!name) throw new Error(`gen-safari: area ${id} has no name (${language})`);
      return name;
    });
  const en = numbered(pick('en').map((name) => asRoute(name).replace(/ \(main(?: area)?\)$/i, '')));
  const de = numbered(pick('de'));
  areas.forEach(({ id }, i) => {
    if (ENGLISH_LEFT.test(de[i])) {
      throw new Error(`gen-safari: area ${id} is not in German: "${de[i]}"`);
    }
  });
  return en.map((name, i) => ({ en: name, de: de[i] }));
}
