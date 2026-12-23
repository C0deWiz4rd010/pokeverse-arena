/**
 * Which alternate forms the app lists, and what they are called in German. Shared by
 * gen-form-index.mjs and gen-species-names.mjs, so both know the same forms by the same names.
 */

/** The CSV exports the two generators need for this, with their columns. */
export const FORM_SOURCES = [
  ['pokemon.csv', ['id', 'identifier', 'species_id', 'is_default', 'height', 'weight']],
  ['pokemon_forms.csv', ['id', 'pokemon_id', 'is_default', 'is_mega', 'is_battle_only']],
  ['pokemon_form_names.csv', ['pokemon_form_id', 'local_language_id', 'form_name', 'pokemon_name']],
  ['pokemon_types.csv', ['pokemon_id', 'type_id', 'slot']],
  ['pokemon_stats.csv', ['pokemon_id', 'stat_id', 'base_stat']],
  ['pokemon_abilities.csv', ['pokemon_id', 'ability_id', 'is_hidden', 'slot']],
];

/**
 * Gigantamax and totems only change the size in this app, Let's Go starters are not playable, and
 * the Power Construct Zygardes look and read like the ones without it.
 */
const SKIP = /-gmax$|-totem|-starter$|-power-construct$/;

/** pokemon id → its rows without the id, ordered by the column at `order` (of what is left). */
function group(rows, order) {
  const map = new Map();
  for (const [id, ...rest] of rows) {
    const list = map.get(id) ?? [];
    list.push(rest);
    map.set(id, list);
  }
  for (const list of map.values()) list.sort((a, b) => Number(a[order]) - Number(b[order]));
  return map;
}

/**
 * The forms worth listing: a form counts only if its types, base stats or abilities differ from
 * the default and from every form of the species kept before it. Returns the kept rows of
 * pokemon.csv (in id order) and the grouped traits of every Pokémon.
 */
export function keptForms(pokemon, types, stats, abilities) {
  const traits = {
    types: group(types, 1),
    stats: group(stats, 0),
    abilities: group(abilities, 2),
  };
  const signature = (id) =>
    JSON.stringify([traits.types.get(id), traits.stats.get(id), traits.abilities.get(id) ?? []]);
  const defaults = new Map(pokemon.filter((p) => p[3] === '1').map((p) => [p[2], p[0]]));
  const seen = new Map();
  const kept = [];
  for (const row of [...pokemon].sort((a, b) => Number(a[0]) - Number(b[0]))) {
    const [id, slug, species, isDefault] = row;
    if (isDefault === '1' || SKIP.test(slug)) continue;
    let known = seen.get(species);
    if (!known) seen.set(species, (known = new Set([signature(defaults.get(species))])));
    const own = signature(id);
    if (known.has(own)) continue;
    known.add(own);
    kept.push(row);
  }
  return { kept, traits };
}

const BREEDS = { combat: 'Kampf', blaze: 'Feuer', aqua: 'Wasser' };

/** Forms PokéAPI has no full German name for and no rule covers. */
const BY_HAND = {
  'oinkologne-female': 'Fragrunz (weiblich)',
  'palafin-hero': 'Delfinator (Heldenform)',
  'squawkabilly-yellow-plumage': 'Krawalloro (gelbe Federn)',
  'gimmighoul-roaming': 'Gierspenst (Wanderform)',
  'ursaluna-bloodmoon': 'Ursaluna (Blutmond)',
  'ogerpon-wellspring-mask': 'Ogerpon (Brunnenmaske)',
  'ogerpon-hearthflame-mask': 'Ogerpon (Ofenmaske)',
  'ogerpon-cornerstone-mask': 'Ogerpon (Fundamentmaske)',
  'terapagos-terastal': 'Terapagos (Terakristallform)',
  'terapagos-stellar': 'Terapagos (Stellarform)',
};

/** The German name of a kept form; `official` is PokéAPI's own full name, when it has one. */
export function germanFormName(slug, official, species) {
  // PokéAPI writes "Alola Raichu"; German joins a region and a name with a hyphen.
  if (official) return official.replace(/^(Alola|Galar|Hisui|Paldea) /, '$1-');
  if (!species) return '';
  const mega = /-mega(?:-([xyz]))?$/.exec(slug);
  if (mega) return `Mega-${species}${mega[1] ? ` ${mega[1].toUpperCase()}` : ''}`;
  const breed = /^tauros-paldea-(combat|blaze|aqua)-breed$/.exec(slug);
  if (breed) return `Paldea-${species} (${BREEDS[breed[1]]})`;
  if (slug === 'wooper-paldea') return `Paldea-${species}`;
  return BY_HAND[slug] ?? '';
}
