import { idFromUrl, officialArtwork } from '../api/pokeapi-endpoints';
import type {
  AbilityDto,
  ChainLinkDto,
  EvolutionChainDto,
  EvolutionDetailDto,
  MoveDto,
  PokemonDto,
  PokemonSpeciesDto,
} from '../dto/pokeapi.dto';
import type { PokemonType } from '../utils/type-chart';
import type { StatKey } from '../utils/stat-calculator';

/** Lightweight entry for the Pokedex grid (types/gen filled in by enrichment). */
export interface PokedexEntry {
  id: number;
  name: string;
  artwork: string;
  /** Filled in lazily by the one-time type-list enrichment ([] until then). */
  types: PokemonType[];
  /** Debut generation 1–9 (0 until enriched). */
  gen: number;
}

export interface PokemonStats {
  hp: number;
  attack: number;
  defense: number;
  'special-attack': number;
  'special-defense': number;
  speed: number;
}

export interface PokemonAbilityRef {
  name: string;
  isHidden: boolean;
}

/** One way a species learns a move in one game (version group). */
export interface LearnEntry {
  versionGroup: string;
  method: string;
  /** Level for level-up moves (0 = on evolution / not by level). */
  level: number;
}

export interface LearnableMove {
  name: string;
  /** Summary from the newest game that has the move (level-up preferred). */
  levelLearnedAt: number;
  method: string;
  /** Every game × method this species learns the move by (absent in hand-made fixtures). */
  entries?: LearnEntry[];
}

/** Ergonomic Pokemon view-model used throughout the UI. */
export interface Pokemon {
  id: number;
  name: string;
  types: PokemonType[];
  heightM: number;
  weightKg: number;
  baseExperience: number | null;
  stats: PokemonStats;
  baseStatTotal: number;
  abilities: PokemonAbilityRef[];
  moves: LearnableMove[];
  sprites: {
    default: string;
    shiny: string;
    animatedFront: string | null;
    animatedBack: string | null;
    animatedFrontShiny?: string | null;
    animatedBackShiny?: string | null;
    /** Still back sprites (game sprites; there is no back artwork). */
    back?: string | null;
    backShiny?: string | null;
  };
  cry: string | null;
  speciesId: number;
}

export interface SpeciesInfo {
  id: number;
  name: string;
  genus: string;
  flavorText: string;
  /** German name / genus / Pokédex entry when PokéAPI has them (shown in the German UI). */
  de: { name: string; genus: string; flavorText: string } | null;
  color: string;
  shape: string | null;
  habitat: string | null;
  generation: string;
  eggGroups: string[];
  captureRate: number;
  baseHappiness: number | null;
  genderRate: number;
  isBaby: boolean;
  isLegendary: boolean;
  isMythical: boolean;
  evolutionChainId: number;
  varieties: string[];
}

/** One translatable piece of an evolution condition: an English template plus parameters. */
export interface EvolutionPart {
  readonly text: string;
  readonly params: readonly (string | number)[];
}

export interface EvolutionNode {
  id: number;
  name: string;
  artwork: string;
  /** English one-line summary of how this stage is reached (null for the chain's root). */
  trigger: string | null;
  /** The same, structured: alternative methods, each a list of parts (all must hold). */
  methods?: EvolutionPart[][];
  children: EvolutionNode[];
}

export interface AbilityInfo {
  id: number;
  name: string;
  effect: string;
  shortEffect: string;
}

export interface MoveInfo {
  id: number;
  name: string;
  type: PokemonType;
  damageClass: 'physical' | 'special' | 'status';
  power: number | null;
  accuracy: number | null;
  pp: number | null;
  priority: number;
  effect: string;
  ailment: string | null;
  ailmentChance: number;
  critRate: number;
  minHits: number | null;
  maxHits: number | null;
}

/* ----------------------------------------------------------------- mappers */

const STAT_KEYS: StatKey[] = [
  'hp',
  'attack',
  'defense',
  'special-attack',
  'special-defense',
  'speed',
];

function flavorFor(
  entries: { flavor_text: string; language: { name: string } }[],
  lang: string,
): string {
  // later games come last; prefer the newest entry in the language
  const hit = [...entries].reverse().find((e) => e.language.name === lang);
  return (hit?.flavor_text ?? '').replace(/[\n\f\r]/g, ' ').trim();
}

function localized(
  dto: PokemonSpeciesDto,
  lang: string,
): { name: string; genus: string; flavorText: string } | null {
  const name = dto.names?.find((n) => n.language.name === lang)?.name ?? '';
  const genus = dto.genera.find((g) => g.language.name === lang)?.genus ?? '';
  const flavorText = flavorFor(dto.flavor_text_entries, lang);
  return name || genus || flavorText ? { name, genus, flavorText } : null;
}

function englishEffect(
  entries: { effect: string; short_effect: string; language: { name: string } }[],
): {
  effect: string;
  shortEffect: string;
} {
  const en = entries.find((e) => e.language.name === 'en');
  return { effect: en?.effect ?? '', shortEffect: en?.short_effect ?? '' };
}

export function mapPokemon(dto: PokemonDto): Pokemon {
  const stats = STAT_KEYS.reduce((acc, key) => {
    acc[key] = dto.stats.find((s) => s.stat.name === key)?.base_stat ?? 0;
    return acc;
  }, {} as PokemonStats);

  const showdown = dto.sprites.other?.showdown;
  const artwork = dto.sprites.other?.['official-artwork']?.front_default ?? officialArtwork(dto.id);
  const shinyArt =
    dto.sprites.other?.['official-artwork']?.front_shiny ?? officialArtwork(dto.id, true);

  // Sort copies: the DTO is the cached response object and must stay untouched.
  return {
    id: dto.id,
    name: dto.name,
    types: [...dto.types].sort((a, b) => a.slot - b.slot).map((t) => t.type.name as PokemonType),
    heightM: dto.height / 10,
    weightKg: dto.weight / 10,
    baseExperience: dto.base_experience,
    stats,
    baseStatTotal: STAT_KEYS.reduce((sum, key) => sum + stats[key], 0),
    abilities: [...dto.abilities]
      .sort((a, b) => a.slot - b.slot)
      .map((a) => ({ name: a.ability.name, isHidden: a.is_hidden })),
    moves: mapLearnset(dto),
    sprites: {
      default: artwork,
      shiny: shinyArt,
      animatedFront: showdown?.front_default ?? null,
      animatedBack: showdown?.back_default ?? null,
      animatedFrontShiny: showdown?.front_shiny ?? null,
      animatedBackShiny: showdown?.back_shiny ?? null,
      back: dto.sprites.back_default ?? null,
      backShiny: dto.sprites.back_shiny ?? null,
    },
    cry: dto.cries?.latest ?? null,
    speciesId: idFromUrl(dto.species.url),
  };
}

/** Main-series version groups, oldest first (PokéAPI slugs). */
export const VERSION_GROUP_ORDER: readonly string[] = [
  'red-blue',
  'yellow',
  'gold-silver',
  'crystal',
  'ruby-sapphire',
  'emerald',
  'colosseum',
  'xd',
  'firered-leafgreen',
  'diamond-pearl',
  'platinum',
  'heartgold-soulsilver',
  'black-white',
  'black-2-white-2',
  'x-y',
  'omega-ruby-alpha-sapphire',
  'sun-moon',
  'ultra-sun-ultra-moon',
  'lets-go-pikachu-lets-go-eevee',
  'sword-shield',
  'the-isle-of-armor',
  'the-crown-tundra',
  'brilliant-diamond-and-shining-pearl',
  'legends-arceus',
  'scarlet-violet',
  'the-teal-mask',
  'the-indigo-disk',
];

/** Chronological rank of a version group (unknown groups sort before every known one). */
export function versionGroupRank(group: string): number {
  return VERSION_GROUP_ORDER.indexOf(group);
}

/** The four learn methods with their own tab; everything else is "other". */
export const MAIN_LEARN_METHODS: readonly string[] = ['level-up', 'machine', 'egg', 'tutor'];

const METHOD_PRIORITY = ['level-up', 'machine', 'tutor', 'egg'];
const methodRank = (m: string) => {
  const i = METHOD_PRIORITY.indexOf(m);
  return i < 0 ? METHOD_PRIORITY.length : i;
};

/**
 * The species' full learnset: every move with every (version group, method, level) entry, plus
 * a summary from the newest game that has the move — level-up preferred over TM, tutor and egg,
 * so the shown method no longer depends on PokéAPI's array order.
 */
export function mapLearnset(dto: PokemonDto): LearnableMove[] {
  return dto.moves
    .map((m) => {
      const entries: LearnEntry[] = m.version_group_details.map((d) => ({
        versionGroup: d.version_group.name,
        method: d.move_learn_method.name,
        level: d.level_learned_at,
      }));
      const newest = Math.max(-1, ...entries.map((e) => versionGroupRank(e.versionGroup)));
      const best = entries
        .filter((e) => versionGroupRank(e.versionGroup) === newest)
        .sort((a, b) => methodRank(a.method) - methodRank(b.method) || a.level - b.level)[0];
      return {
        name: m.move.name,
        levelLearnedAt: best?.level ?? 0,
        method: best?.method ?? 'unknown',
        entries,
      };
    })
    .sort((a, b) => a.levelLearnedAt - b.levelLearnedAt || a.name.localeCompare(b.name));
}

/** Version groups the learnset covers, newest first. */
export function learnsetVersionGroups(moves: readonly LearnableMove[]): string[] {
  const groups = new Set<string>();
  for (const m of moves) for (const e of m.entries ?? []) groups.add(e.versionGroup);
  return [...groups].sort((a, b) => versionGroupRank(b) - versionGroupRank(a));
}

/** A move as learned in one version group by one method (level for level-up). */
export interface VersionMove {
  readonly name: string;
  readonly level: number;
  readonly method: string;
}

/**
 * Moves learned in `group` by `method` (`'other'` = every method without its own tab), sorted
 * by level then name. Without per-version entries the summary method is used.
 */
export function movesForVersion(
  moves: readonly LearnableMove[],
  group: string | null,
  method: string,
): VersionMove[] {
  const matches = (m: string) =>
    method === 'other' ? !MAIN_LEARN_METHODS.includes(m) : m === method;
  const out: VersionMove[] = [];
  for (const mv of moves) {
    if (!mv.entries?.length || group === null) {
      if (matches(mv.method))
        out.push({ name: mv.name, level: mv.levelLearnedAt, method: mv.method });
      continue;
    }
    const hits = mv.entries.filter((e) => e.versionGroup === group && matches(e.method));
    if (!hits.length) continue;
    const level = Math.min(...hits.map((e) => e.level));
    out.push({ name: mv.name, level, method: hits[0]!.method });
  }
  return out.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
}

export function mapSpecies(dto: PokemonSpeciesDto): SpeciesInfo {
  return {
    id: dto.id,
    name: dto.name,
    genus: dto.genera.find((g) => g.language.name === 'en')?.genus ?? '',
    flavorText: flavorFor(dto.flavor_text_entries, 'en'),
    de: localized(dto, 'de'),
    color: dto.color.name,
    shape: dto.shape?.name ?? null,
    habitat: dto.habitat?.name ?? null,
    generation: dto.generation.name,
    eggGroups: dto.egg_groups.map((g) => g.name),
    captureRate: dto.capture_rate,
    baseHappiness: dto.base_happiness,
    genderRate: dto.gender_rate,
    isBaby: dto.is_baby,
    isLegendary: dto.is_legendary,
    isMythical: dto.is_mythical,
    evolutionChainId: idFromUrl(dto.evolution_chain.url),
    varieties: dto.varieties.map((v) => v.pokemon.name),
  };
}

/** "water-stone" → "Water Stone" (names inside evolution conditions). */
function displayName(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

const part = (text: string, ...params: (string | number)[]): EvolutionPart => ({ text, params });

/**
 * Every condition of one evolution method, as translatable parts: trigger, level, item, held
 * item, friendship / affection / beauty, time of day, known move (type), location, gender,
 * rain, party, stats and trade partner. "Level up" only appears when nothing else says more.
 */
export function describeEvolution(detail: EvolutionDetailDto): EvolutionPart[] {
  const parts: EvolutionPart[] = [];
  const trigger = detail.trigger.name;
  if (trigger === 'trade') {
    if (detail.held_item) parts.push(part('Trade holding {0}', displayName(detail.held_item.name)));
    else if (detail.trade_species)
      parts.push(part('Trade for {0}', displayName(detail.trade_species.name)));
    else parts.push(part('Trade'));
  }
  if (detail.min_level) parts.push(part('Lv. {0}', detail.min_level));
  if (detail.item) parts.push(part('Use {0}', displayName(detail.item.name)));
  if (detail.held_item && trigger !== 'trade')
    parts.push(part('Holding {0}', displayName(detail.held_item.name)));
  if (detail.min_happiness) parts.push(part('High friendship'));
  if (detail.min_affection) parts.push(part('High affection'));
  if (detail.min_beauty) parts.push(part('High beauty'));
  if (detail.time_of_day === 'day') parts.push(part('Daytime'));
  else if (detail.time_of_day === 'night') parts.push(part('Night'));
  else if (detail.time_of_day === 'dusk') parts.push(part('Dusk'));
  if (detail.known_move) parts.push(part('Knows {0}', displayName(detail.known_move.name)));
  if (detail.known_move_type)
    parts.push(part('Knows a {0}-type move', displayName(detail.known_move_type.name)));
  if (detail.location) parts.push(part('At {0}', displayName(detail.location.name)));
  if (detail.gender === 1) parts.push(part('Female'));
  else if (detail.gender === 2) parts.push(part('Male'));
  if (detail.needs_overworld_rain) parts.push(part('In the rain'));
  if (detail.turn_upside_down) parts.push(part('Device held upside down'));
  if (detail.party_species)
    parts.push(part('With {0} in the party', displayName(detail.party_species.name)));
  if (detail.party_type)
    parts.push(part('With a {0}-type in the party', displayName(detail.party_type.name)));
  if (detail.relative_physical_stats === 1) parts.push(part('Attack > Defense'));
  else if (detail.relative_physical_stats === -1) parts.push(part('Attack < Defense'));
  else if (detail.relative_physical_stats === 0) parts.push(part('Attack = Defense'));
  if (!parts.length) {
    parts.push(trigger === 'level-up' ? part('Level up') : part('{0}', displayName(trigger)));
  }
  return parts;
}

/** Fill a part's English template with its parameters. */
function partText(p: EvolutionPart): string {
  return p.text.replace(/\{(\d+)\}/g, (_, i: string) => String(p.params[Number(i)] ?? ''));
}

export function mapEvolutionChain(dto: EvolutionChainDto): EvolutionNode {
  const walk = (link: ChainLinkDto, root: boolean): EvolutionNode => {
    const id = idFromUrl(link.species.url);
    // One method per distinct condition set (PokéAPI repeats them per game), at most three.
    const seen = new Set<string>();
    const methods: EvolutionPart[][] = [];
    if (!root) {
      for (const detail of link.evolution_details) {
        const parts = describeEvolution(detail);
        const key = parts.map(partText).join(' · ');
        if (seen.has(key)) continue;
        seen.add(key);
        methods.push(parts);
        if (methods.length >= 3) break;
      }
    }
    return {
      id,
      name: link.species.name,
      artwork: officialArtwork(id),
      trigger: methods.length ? [...seen].join(' / ') : null,
      methods,
      children: link.evolves_to.map((child) => walk(child, false)),
    };
  };
  return walk(dto.chain, true);
}

export function mapAbility(dto: AbilityDto): AbilityInfo {
  const { effect, shortEffect } = englishEffect(dto.effect_entries);
  return { id: dto.id, name: dto.name, effect, shortEffect };
}

export function mapMoveInfo(dto: MoveDto): MoveInfo {
  const en = dto.effect_entries.find((e) => e.language.name === 'en');
  const effect = (en?.short_effect ?? en?.effect ?? '').replace(
    /\$effect_chance/g,
    String(dto.effect_chance ?? 0),
  );
  return {
    id: dto.id,
    name: dto.name,
    type: dto.type.name as PokemonType,
    damageClass: (dto.damage_class?.name ?? 'status') as MoveInfo['damageClass'],
    power: dto.power,
    accuracy: dto.accuracy,
    pp: dto.pp,
    priority: dto.priority,
    effect,
    ailment:
      dto.meta?.ailment.name && dto.meta.ailment.name !== 'none' ? dto.meta.ailment.name : null,
    ailmentChance: dto.meta?.ailment_chance ?? 0,
    critRate: dto.meta?.crit_rate ?? 0,
    minHits: dto.meta?.min_hits ?? null,
    maxHits: dto.meta?.max_hits ?? null,
  };
}
