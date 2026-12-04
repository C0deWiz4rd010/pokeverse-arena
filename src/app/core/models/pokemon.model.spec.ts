import { describe, expect, it } from 'vitest';
import type {
  AbilityDto,
  ChainLinkDto,
  EvolutionChainDto,
  MoveDto,
  PokemonDto,
  PokemonSpeciesDto,
} from '../dto/pokeapi.dto';
import {
  describeEvolution,
  learnsetVersionGroups,
  mapAbility,
  mapEvolutionChain,
  mapMoveInfo,
  mapPokemon,
  mapSpecies,
  movesForVersion,
  versionGroupRank,
} from './pokemon.model';

const res = (name: string, id?: number) => ({
  name,
  url: `https://pokeapi.co/api/v2/x/${id ?? 0}/`,
});

function pokemonDto(over: Partial<PokemonDto> = {}): PokemonDto {
  return {
    id: 6,
    name: 'charizard',
    height: 17,
    weight: 905,
    base_experience: 267,
    order: 7,
    is_default: true,
    sprites: {
      front_default: null,
      front_shiny: null,
      back_default: null,
      back_shiny: null,
      other: {
        'official-artwork': { front_default: 'art.png', front_shiny: 'shiny.png' },
        showdown: {
          front_default: 'f.gif',
          back_default: 'b.gif',
          front_shiny: null,
          back_shiny: null,
        },
      },
    },
    types: [
      { slot: 2, type: res('flying') },
      { slot: 1, type: res('fire') },
    ],
    abilities: [
      { slot: 3, is_hidden: true, ability: res('solar-power') },
      { slot: 1, is_hidden: false, ability: res('blaze') },
    ],
    stats: [
      { base_stat: 78, effort: 0, stat: res('hp') },
      { base_stat: 84, effort: 0, stat: res('attack') },
      { base_stat: 78, effort: 0, stat: res('defense') },
      { base_stat: 109, effort: 3, stat: res('special-attack') },
      { base_stat: 85, effort: 0, stat: res('special-defense') },
      { base_stat: 100, effort: 0, stat: res('speed') },
    ],
    moves: [
      {
        move: res('slash'),
        version_group_details: [
          {
            level_learned_at: 1,
            move_learn_method: res('level-up'),
            version_group: res('red-blue'),
          },
          {
            level_learned_at: 36,
            move_learn_method: res('level-up'),
            version_group: res('sword-shield'),
          },
        ],
      },
      {
        move: res('ember'),
        version_group_details: [
          { level_learned_at: 7, move_learn_method: res('level-up'), version_group: res('x') },
        ],
      },
      { move: res('fly'), version_group_details: [] },
      {
        move: res('air-slash'),
        version_group_details: [
          { level_learned_at: 7, move_learn_method: res('level-up'), version_group: res('x') },
        ],
      },
    ],
    species: { name: 'charizard', url: 'https://pokeapi.co/api/v2/pokemon-species/6/' },
    cries: { latest: 'cry.ogg', legacy: null },
    ...over,
  };
}

function speciesDto(over: Partial<PokemonSpeciesDto> = {}): PokemonSpeciesDto {
  return {
    id: 6,
    name: 'charizard',
    order: 7,
    gender_rate: 1,
    capture_rate: 45,
    base_happiness: 50,
    is_baby: false,
    is_legendary: false,
    is_mythical: false,
    hatch_counter: 20,
    has_gender_differences: false,
    forms_switchable: false,
    growth_rate: null,
    egg_groups: [res('monster'), res('dragon')],
    color: res('red'),
    shape: res('upright'),
    habitat: res('mountain'),
    generation: res('generation-i'),
    evolves_from_species: null,
    evolution_chain: { url: 'https://pokeapi.co/api/v2/evolution-chain/2/' },
    flavor_text_entries: [
      { flavor_text: 'Old\ntext', language: res('en') },
      { flavor_text: 'Neuer\fText', language: res('de') },
      { flavor_text: 'Newest\nEnglish\ftext ', language: res('en') },
    ],
    genera: [
      { genus: 'Flame Pokémon', language: res('en') },
      { genus: 'Flammen-Pokémon', language: res('de') },
    ],
    names: [
      { name: 'Glurak', language: res('de') },
      { name: 'Charizard', language: res('en') },
    ],
    varieties: [
      { is_default: true, pokemon: res('charizard') },
      { is_default: false, pokemon: res('charizard-mega-x') },
    ],
    ...over,
  };
}

describe('mapPokemon', () => {
  it('maps units, sorts slots and totals the base stats', () => {
    const p = mapPokemon(pokemonDto());
    expect(p.heightM).toBe(1.7);
    expect(p.weightKg).toBe(90.5);
    expect(p.types).toEqual(['fire', 'flying']);
    expect(p.abilities).toEqual([
      { name: 'blaze', isHidden: false },
      { name: 'solar-power', isHidden: true },
    ]);
    expect(p.stats['special-attack']).toBe(109);
    expect(p.baseStatTotal).toBe(78 + 84 + 78 + 109 + 85 + 100);
    expect(p.speciesId).toBe(6);
    expect(p.cry).toBe('cry.ogg');
  });

  it('uses artwork and showdown sprites when present', () => {
    const p = mapPokemon(pokemonDto());
    expect(p.sprites).toEqual({
      default: 'art.png',
      shiny: 'shiny.png',
      animatedFront: 'f.gif',
      animatedBack: 'b.gif',
      animatedFrontShiny: null,
      animatedBackShiny: null,
      back: null,
      backShiny: null,
    });
  });

  it('maps still back sprites and the shiny showdown sprites', () => {
    const p = mapPokemon(
      pokemonDto({
        sprites: {
          front_default: 'front.png',
          front_shiny: null,
          back_default: 'back.png',
          back_shiny: 'back-shiny.png',
          other: {
            showdown: {
              front_default: 'f.gif',
              back_default: 'b.gif',
              front_shiny: 'fs.gif',
              back_shiny: 'bs.gif',
            },
          },
        },
      }),
    );
    expect(p.sprites).toMatchObject({
      back: 'back.png',
      backShiny: 'back-shiny.png',
      animatedFrontShiny: 'fs.gif',
      animatedBackShiny: 'bs.gif',
    });
  });

  it('does not reorder the cached DTO arrays', () => {
    const dto = pokemonDto();
    mapPokemon(dto);
    expect(dto.types.map((t) => t.slot)).toEqual([2, 1]);
    expect(dto.abilities.map((a) => a.slot)).toEqual([3, 1]);
  });

  it('falls back to CDN artwork, zero stats and null cry', () => {
    const p = mapPokemon(
      pokemonDto({
        sprites: { front_default: null, front_shiny: null, back_default: null, back_shiny: null },
        stats: [{ base_stat: 10, effort: 0, stat: res('hp') }],
        cries: undefined,
      }),
    );
    expect(p.sprites.default).toContain('/other/official-artwork/6.png');
    expect(p.sprites.shiny).toContain('/other/official-artwork/shiny/6.png');
    expect(p.sprites.animatedFront).toBeNull();
    expect(p.sprites.animatedBack).toBeNull();
    expect(p.stats.attack).toBe(0);
    expect(p.baseStatTotal).toBe(10);
    expect(p.cry).toBeNull();
  });

  it('sorts moves by level then name and picks the latest version detail', () => {
    const p = mapPokemon(pokemonDto());
    expect(p.moves.map((m) => [m.name, m.levelLearnedAt, m.method])).toEqual([
      ['fly', 0, 'unknown'],
      ['air-slash', 7, 'level-up'],
      ['ember', 7, 'level-up'],
      ['slash', 36, 'level-up'],
    ]);
  });
});

describe('learnset', () => {
  const vgd = (group: string, method: string, level = 0) => ({
    level_learned_at: level,
    move_learn_method: res(method),
    version_group: res(group),
  });
  const dto = pokemonDto({
    moves: [
      // Level-up in the newest game and TM there too: level-up wins, whatever the array order.
      {
        move: res('flamethrower'),
        version_group_details: [
          vgd('scarlet-violet', 'machine'),
          vgd('scarlet-violet', 'level-up', 42),
          vgd('red-blue', 'level-up', 46),
        ],
      },
      { move: res('fire-blast'), version_group_details: [vgd('red-blue', 'machine')] },
      { move: res('belly-drum'), version_group_details: [vgd('scarlet-violet', 'egg')] },
      {
        move: res('dragon-ascent'),
        version_group_details: [vgd('scarlet-violet', 'zygarde-cube')],
      },
    ],
  });
  const moves = mapPokemon(dto).moves;

  it('keeps every entry and summarises from the newest game, level-up first', () => {
    const flame = moves.find((m) => m.name === 'flamethrower')!;
    expect(flame).toMatchObject({ method: 'level-up', levelLearnedAt: 42 });
    expect(flame.entries).toHaveLength(3);
  });

  it('lists version groups newest first', () => {
    expect(learnsetVersionGroups(moves)).toEqual(['scarlet-violet', 'red-blue']);
    expect(versionGroupRank('scarlet-violet')).toBeGreaterThan(versionGroupRank('red-blue'));
  });

  it('filters by game and method, with an "other" bucket', () => {
    expect(movesForVersion(moves, 'scarlet-violet', 'level-up')).toEqual([
      { name: 'flamethrower', level: 42, method: 'level-up' },
    ]);
    expect(movesForVersion(moves, 'scarlet-violet', 'machine').map((m) => m.name)).toEqual([
      'flamethrower',
    ]);
    expect(movesForVersion(moves, 'red-blue', 'machine').map((m) => m.name)).toEqual([
      'fire-blast',
    ]);
    expect(movesForVersion(moves, 'scarlet-violet', 'other').map((m) => m.name)).toEqual([
      'dragon-ascent',
    ]);
    expect(movesForVersion(moves, 'red-blue', 'level-up')).toEqual([
      { name: 'flamethrower', level: 46, method: 'level-up' },
    ]);
  });

  it('falls back to the summary method without per-game entries', () => {
    const plain = [{ name: 'tackle', levelLearnedAt: 1, method: 'level-up' }];
    expect(movesForVersion(plain, null, 'level-up')).toEqual([
      { name: 'tackle', level: 1, method: 'level-up' },
    ]);
  });
});

describe('mapSpecies', () => {
  it('maps English text, cleans whitespace and prefers the newest entry', () => {
    const s = mapSpecies(speciesDto());
    expect(s.genus).toBe('Flame Pokémon');
    expect(s.flavorText).toBe('Newest English text');
    expect(s.eggGroups).toEqual(['monster', 'dragon']);
    expect(s.evolutionChainId).toBe(2);
    expect(s.varieties).toEqual(['charizard', 'charizard-mega-x']);
    expect(s.shape).toBe('upright');
    expect(s.habitat).toBe('mountain');
    expect(s.generation).toBe('generation-i');
  });

  it('adds a German localisation when available', () => {
    expect(mapSpecies(speciesDto()).de).toEqual({
      name: 'Glurak',
      genus: 'Flammen-Pokémon',
      flavorText: 'Neuer Text',
    });
  });

  it('returns null German data and null shape/habitat when absent', () => {
    const s = mapSpecies(
      speciesDto({
        names: undefined,
        genera: [{ genus: 'Flame', language: res('en') }],
        flavor_text_entries: [{ flavor_text: 'x', language: res('en') }],
        shape: null,
        habitat: null,
      }),
    );
    expect(s.de).toBeNull();
    expect(s.shape).toBeNull();
    expect(s.habitat).toBeNull();
  });

  it('tolerates missing English entries', () => {
    const s = mapSpecies(speciesDto({ genera: [], flavor_text_entries: [] }));
    expect(s.genus).toBe('');
    expect(s.flavorText).toBe('');
  });
});

describe('mapEvolutionChain', () => {
  const link = (
    id: number,
    name: string,
    details: ChainLinkDto['evolution_details'],
    evolves_to: ChainLinkDto[] = [],
  ): ChainLinkDto => ({
    is_baby: false,
    species: { name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` },
    evolution_details: details,
    evolves_to,
  });
  const detail = (over: Partial<ChainLinkDto['evolution_details'][number]> = {}) => ({
    min_level: null,
    trigger: res('level-up'),
    item: null,
    min_happiness: null,
    time_of_day: '',
    known_move: null,
    location: null,
    ...over,
  });

  it('builds a tree with level, item and trigger labels', () => {
    const dto: EvolutionChainDto = {
      id: 67,
      chain: link(
        133,
        'eevee',
        [],
        [
          link(134, 'vaporeon', [detail({ item: res('water-stone') })]),
          link(135, 'jolteon', [detail({ trigger: res('trade-me') })]),
          link(136, 'flareon', [detail({ min_level: 16 })], [link(137, 'x', [])]),
        ],
      ),
    };
    const root = mapEvolutionChain(dto);
    expect(root.id).toBe(133);
    expect(root.trigger).toBeNull();
    expect(root.artwork).toContain('/133.png');
    expect(root.children.map((c) => [c.name, c.trigger])).toEqual([
      ['vaporeon', 'Use Water Stone'],
      ['jolteon', 'Trade Me'],
      ['flareon', 'Lv. 16'],
    ]);
    expect(root.children[2]!.children[0]!.trigger).toBeNull();
    expect(root.methods).toEqual([]);
  });

  it('keeps friendship, time of day, moves and locations (Eevee)', () => {
    const dto: EvolutionChainDto = {
      id: 67,
      chain: link(
        133,
        'eevee',
        [],
        [
          link(196, 'espeon', [detail({ min_happiness: 160, time_of_day: 'day' })]),
          link(197, 'umbreon', [detail({ min_happiness: 160, time_of_day: 'night' })]),
          link(700, 'sylveon', [
            detail({ min_affection: 2, known_move_type: res('fairy') }),
            detail({ min_affection: 2, known_move_type: res('fairy') }),
          ]),
          link(470, 'leafeon', [
            detail({ location: res('eterna-forest') }),
            detail({ trigger: res('use-item'), item: res('leaf-stone') }),
          ]),
        ],
      ),
    };
    const [espeon, umbreon, sylveon, leafeon] = mapEvolutionChain(dto).children;
    expect(espeon!.trigger).toBe('High friendship · Daytime');
    expect(umbreon!.trigger).toBe('High friendship · Night');
    expect(sylveon!.trigger).toBe('High affection · Knows a Fairy-type move');
    expect(sylveon!.methods).toHaveLength(1); // duplicates per game collapse
    expect(leafeon!.trigger).toBe('At Eterna Forest / Use Leaf Stone');
    expect(espeon!.methods![0]).toEqual([
      { text: 'High friendship', params: [] },
      { text: 'Daytime', params: [] },
    ]);
  });

  it('names trade evolutions with their held item', () => {
    const dto: EvolutionChainDto = {
      id: 1,
      chain: link(
        95,
        'onix',
        [],
        [link(208, 'steelix', [detail({ trigger: res('trade'), held_item: res('metal-coat') })])],
      ),
    };
    const steelix = mapEvolutionChain(dto).children[0]!;
    expect(steelix.trigger).toBe('Trade holding Metal Coat');
    expect(steelix.methods![0]).toEqual([{ text: 'Trade holding {0}', params: ['Metal Coat'] }]);
  });
});

describe('describeEvolution', () => {
  const base = {
    min_level: null,
    trigger: res('level-up'),
    item: null,
    min_happiness: null,
    time_of_day: '',
    known_move: null,
    location: null,
  };
  it('falls back to the trigger when nothing else is known', () => {
    expect(describeEvolution(base)).toEqual([{ text: 'Level up', params: [] }]);
    expect(describeEvolution({ ...base, trigger: res('shed') })).toEqual([
      { text: '{0}', params: ['Shed'] },
    ]);
  });
  it('covers gender, rain, party and stats', () => {
    const texts = describeEvolution({
      ...base,
      min_level: 30,
      gender: 1,
      needs_overworld_rain: true,
      party_type: res('dark'),
      relative_physical_stats: 1,
      known_move: res('rollout'),
    }).map((p) => p.text);
    expect(texts).toEqual([
      'Lv. {0}',
      'Knows {0}',
      'Female',
      'In the rain',
      'With a {0}-type in the party',
      'Attack > Defense',
    ]);
  });
});

describe('mapAbility', () => {
  const dto = (entries: AbilityDto['effect_entries']): AbilityDto => ({
    id: 66,
    name: 'blaze',
    is_main_series: true,
    effect_entries: entries,
    flavor_text_entries: [],
  });

  it('picks the English effect', () => {
    const a = mapAbility(
      dto([
        { effect: 'de', short_effect: 'de-s', language: res('de') },
        { effect: 'Long', short_effect: 'Short', language: res('en') },
      ]),
    );
    expect(a).toEqual({ id: 66, name: 'blaze', effect: 'Long', shortEffect: 'Short' });
  });

  it('falls back to empty strings', () => {
    expect(mapAbility(dto([]))).toMatchObject({ effect: '', shortEffect: '' });
  });
});

describe('mapMoveInfo', () => {
  const moveDto = (over: Partial<MoveDto> = {}): MoveDto => ({
    id: 53,
    name: 'flamethrower',
    accuracy: 100,
    power: 90,
    pp: 15,
    priority: 0,
    type: res('fire'),
    damage_class: res('special'),
    effect_chance: 10,
    effect_entries: [
      {
        effect: 'long',
        short_effect: 'Has a $effect_chance% chance to burn.',
        language: res('en'),
      },
    ],
    flavor_text_entries: [],
    meta: {
      ailment: res('burn'),
      ailment_chance: 10,
      crit_rate: 0,
      drain: 0,
      flinch_chance: 0,
      healing: 0,
      max_hits: null,
      min_hits: null,
      stat_chance: 0,
    },
    ...over,
  });

  it('substitutes the effect chance and maps meta', () => {
    const m = mapMoveInfo(moveDto());
    expect(m.effect).toBe('Has a 10% chance to burn.');
    expect(m.ailment).toBe('burn');
    expect(m.ailmentChance).toBe(10);
    expect(m.damageClass).toBe('special');
    expect(m.type).toBe('fire');
  });

  it('defaults for status moves without meta or damage class', () => {
    const m = mapMoveInfo(
      moveDto({
        meta: null,
        damage_class: null,
        effect_chance: null,
        power: null,
        effect_entries: [
          { effect: 'Long only', short_effect: undefined as never, language: res('en') },
        ],
      }),
    );
    expect(m.damageClass).toBe('status');
    expect(m.ailment).toBeNull();
    expect(m.ailmentChance).toBe(0);
    expect(m.critRate).toBe(0);
    expect(m.minHits).toBeNull();
    expect(m.effect).toBe('Long only');
  });

  it('treats the "none" ailment as null and has empty effect without English text', () => {
    const base = moveDto();
    const m = mapMoveInfo(
      moveDto({
        effect_entries: [],
        meta: { ...base.meta!, ailment: res('none'), min_hits: 2, max_hits: 5 },
      }),
    );
    expect(m.ailment).toBeNull();
    expect(m.effect).toBe('');
    expect([m.minHits, m.maxHits]).toEqual([2, 5]);
  });
});
