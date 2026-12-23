import { describe, expect, it } from 'vitest';
import { evolutionAt, friendshipAt, friendshipEvolutions, levelUpEvolutions } from './evolution';
import type { EvolutionChainDto } from '../../core/dto/pokeapi.dto';

// charmander -16-> charmeleon -36-> charizard
const chain: EvolutionChainDto = {
  id: 2,
  chain: {
    is_baby: false,
    species: { name: 'charmander', url: 'https://pokeapi.co/api/v2/pokemon-species/4/' },
    evolution_details: [],
    evolves_to: [
      {
        is_baby: false,
        species: { name: 'charmeleon', url: 'https://pokeapi.co/api/v2/pokemon-species/5/' },
        evolution_details: [
          {
            min_level: 16,
            trigger: { name: 'level-up', url: '' },
            item: null,
            min_happiness: null,
            time_of_day: '',
            known_move: null,
            location: null,
          },
        ],
        evolves_to: [
          {
            is_baby: false,
            species: { name: 'charizard', url: 'https://pokeapi.co/api/v2/pokemon-species/6/' },
            evolution_details: [
              {
                min_level: 36,
                trigger: { name: 'level-up', url: '' },
                item: null,
                min_happiness: null,
                time_of_day: '',
                known_move: null,
                location: null,
              },
            ],
            evolves_to: [],
          },
        ],
      },
    ],
  },
};

describe('evolution', () => {
  it('parses level-up evolutions with ids and levels', () => {
    const map = levelUpEvolutions(chain);
    expect(map['charmander']).toEqual({ to: 'charmeleon', toId: 5, minLevel: 16 });
    expect(map['charmeleon']).toEqual({ to: 'charizard', toId: 6, minLevel: 36 });
    expect(map['charizard']).toBeUndefined();
  });

  it('evolves only at/after the threshold', () => {
    const map = levelUpEvolutions(chain);
    expect(evolutionAt(map, 'charmander', 15)).toBeNull();
    expect(evolutionAt(map, 'charmander', 16)?.to).toBe('charmeleon');
    expect(evolutionAt(map, 'charmeleon', 40)?.to).toBe('charizard');
    expect(evolutionAt(map, 'pikachu', 99)).toBeNull();
  });

  it('ignores non-level-up triggers', () => {
    const itemChain: EvolutionChainDto = {
      id: 1,
      chain: {
        is_baby: false,
        species: { name: 'eevee', url: 'https://pokeapi.co/api/v2/pokemon-species/133/' },
        evolution_details: [],
        evolves_to: [
          {
            is_baby: false,
            species: { name: 'vaporeon', url: 'https://pokeapi.co/api/v2/pokemon-species/134/' },
            evolution_details: [
              {
                min_level: null,
                trigger: { name: 'use-item', url: '' },
                item: { name: 'water-stone', url: '' },
                min_happiness: null,
                time_of_day: '',
                known_move: null,
                location: null,
              },
            ],
            evolves_to: [],
          },
        ],
      },
    };
    expect(levelUpEvolutions(itemChain)['eevee']).toBeUndefined();
  });
});

describe('friendship evolution', () => {
  type Detail = EvolutionChainDto['chain']['evolution_details'][number];
  type Link = EvolutionChainDto['chain'];
  const detail = (patch: Partial<Detail>): Detail => ({
    min_level: null,
    trigger: { name: 'level-up', url: '' },
    item: null,
    min_happiness: null,
    time_of_day: '',
    known_move: null,
    location: null,
    ...patch,
  });
  const link = (
    name: string,
    id: number,
    details: Partial<Detail>[] = [],
    evolves_to: Link[] = [],
  ): Link => ({
    is_baby: false,
    species: { name, url: `https://pokeapi.co/api/v2/pokemon-species/${id}/` },
    evolution_details: details.map(detail),
    evolves_to,
  });
  const steps = (chain: Link) => friendshipEvolutions({ id: 1, chain });

  it('lets Golbat and Riolu evolve once they trust, capped at 160', () => {
    const golbat = steps(link('golbat', 42, [], [link('crobat', 169, [{ min_happiness: 220 }])]));
    expect(friendshipAt(golbat, 'golbat', 159, 'day')).toBeNull();
    expect(friendshipAt(golbat, 'golbat', 160, 'night')).toMatchObject({
      to: 'crobat',
      toId: 169,
      minHappiness: 160,
    });
    const riolu = steps(
      link('riolu', 447, [], [link('lucario', 448, [{ min_happiness: 160, time_of_day: 'day' }])]),
    );
    expect(friendshipAt(riolu, 'riolu', 200, 'dusk')?.to).toBe('lucario');
    expect(friendshipAt(riolu, 'riolu', 200, 'night')).toBeNull();
  });

  it('turns Eevee into Espeon by day and Umbreon by night, never by affection or item', () => {
    const eevee = steps(
      link(
        'eevee',
        133,
        [],
        [
          link('vaporeon', 134, [
            { trigger: { name: 'use-item', url: '' }, item: { name: 'water-stone', url: '' } },
          ]),
          link('sylveon', 700, [{ min_happiness: 160, min_affection: 2 }]),
          link('espeon', 196, [{ min_happiness: 160, time_of_day: 'day' }]),
          link('umbreon', 197, [{ min_happiness: 160, time_of_day: 'night' }]),
        ],
      ),
    );
    expect(friendshipAt(eevee, 'eevee', 160, 'dawn')?.to).toBe('espeon');
    expect(friendshipAt(eevee, 'eevee', 160, 'night')?.to).toBe('umbreon');
  });

  it('never takes it for a species that evolves by level', () => {
    const meowth = steps(
      link('meowth', 52, [], [link('persian', 53, [{ min_level: 28 }, { min_happiness: 160 }])]),
    );
    expect(meowth['meowth']).toBeUndefined();
  });
});
