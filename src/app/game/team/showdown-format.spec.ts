import { describe, expect, it } from 'vitest';
import { formatShowdown, looksLikeJson, parseShowdown } from './showdown-format';

const PASTE = `Sparky (Pikachu) (M) @ Light Ball
Ability: Static
Level: 50
Tera Type: Electric
EVs: 252 SpA / 4 SpD / 252 Spe
Timid Nature
IVs: 0 Atk
- Thunderbolt
- Volt Switch
- Hidden Power [Ice]
- Nasty Plot

Garchomp @ Choice Scarf
Ability: Rough Skin
Jolly Nature
- Earthquake
- Dragon Claw
- U-turn
- Stone Edge
- Fire Fang

Mr. Mime (F)
Ability: Filter
- Psychic`;

describe('parseShowdown', () => {
  const { sets, warnings } = parseShowdown(PASTE);

  it('reads species, nickname, ability, level and nature', () => {
    expect(sets).toHaveLength(3);
    expect(sets[0]).toMatchObject({
      species: 'pikachu',
      nickname: 'Sparky',
      item: 'light-ball',
      ability: 'static',
      level: 50,
      nature: 'Timid',
    });
    expect(sets[1]).toMatchObject({
      species: 'garchomp',
      nickname: '',
      ability: 'rough-skin',
      level: null,
      nature: 'Jolly',
    });
    expect(sets[2]).toMatchObject({ species: 'mr-mime', nickname: '', ability: 'filter' });
  });

  it('turns move names into slugs and keeps four moves', () => {
    expect(sets[0]!.moves).toEqual(['thunderbolt', 'volt-switch', 'hidden-power', 'nasty-plot']);
    expect(sets[1]!.moves).toEqual(['earthquake', 'dragon-claw', 'u-turn', 'stone-edge']);
  });

  it('reports what it ignored', () => {
    expect(warnings).toContain('EVs and IVs are not used and were skipped.');
    expect(warnings).toContain('Tera types are not used and were skipped.');
    expect(warnings).toContain('Held items are not used and were skipped.');
    expect(warnings).toContain('Only four moves per Pokémon were kept.');
  });

  it('reads at most six sets and survives Windows line endings and headers', () => {
    const many = Array.from({ length: 8 }, () => 'Eevee\r\n- Tackle').join('\r\n\r\n');
    const res = parseShowdown('=== [gen9] Team ===\n\n' + many);
    expect(res.sets).toHaveLength(6);
    expect(res.warnings).toContain('Only the first six Pokémon were read.');
  });

  it('returns nothing for empty text', () => {
    expect(parseShowdown('   \n ').sets).toEqual([]);
  });
});

describe('formatShowdown', () => {
  it('writes a paste that parses back to the same team', () => {
    const text = formatShowdown([
      {
        species: 'pikachu',
        nickname: 'Sparky',
        ability: 'lightning-rod',
        level: 50,
        natureName: 'Timid',
        moves: ['thunderbolt', 'volt-switch'],
      },
      { species: 'ho-oh', nickname: '', ability: '', level: 100, natureName: '', moves: [] },
    ]);
    expect(text).toBe(
      [
        'Sparky (Pikachu)',
        'Ability: Lightning Rod',
        'Level: 50',
        'Timid Nature',
        '- Thunderbolt',
        '- Volt Switch',
        '',
        'Ho-Oh',
      ].join('\n'),
    );
    const back = parseShowdown(text).sets;
    expect(back[0]).toMatchObject({
      species: 'pikachu',
      nickname: 'Sparky',
      ability: 'lightning-rod',
      level: 50,
      nature: 'Timid',
      moves: ['thunderbolt', 'volt-switch'],
    });
    expect(back[1]!.species).toBe('ho-oh');
  });

  it('tells JSON from Showdown text', () => {
    expect(looksLikeJson('  {"team": []}')).toBe(true);
    expect(looksLikeJson('Pikachu\n- Thunderbolt')).toBe(false);
  });
});
