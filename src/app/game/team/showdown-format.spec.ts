import { describe, expect, it } from 'vitest';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { SeededRng } from '../../core/utils/rng';
import { readShowdown, showdownNames, writeShowdown } from './showdown-format';
import { NATURE_ORDER } from './team-code';
import { cleanNickname, type TeamSet } from './team-set';

const data = shippedTeamData();
const names = showdownNames(data);
const read = (text: string) => readShowdown(text, names);
const kinds = (text: string) => read(text).notes.map((n) => `${n.kind}:${n.value}`);
const slugOf = (id: number) => data.pokemon[id - 1] ?? data.forms.find((f) => f.id === id)?.slug;
const only = (id: number): TeamSet => ({
  id,
  nickname: '',
  ability: '',
  moves: [],
  level: 100,
  natureName: '',
});

const PASTE = `Sparky (Pikachu) (M) @ Light Ball
Ability: Static
Level: 50
Shiny: Yes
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

describe('readShowdown', () => {
  it('reads a complete team', () => {
    expect(read(PASTE).team).toEqual([
      {
        id: 25,
        nickname: 'Sparky',
        ability: 'static',
        moves: ['thunderbolt', 'volt-switch', 'hidden-power', 'nasty-plot'],
        level: 50,
        natureName: 'Timid',
      },
      {
        id: 445,
        nickname: '',
        ability: 'rough-skin',
        moves: ['earthquake', 'dragon-claw', 'u-turn', 'stone-edge'],
        level: 100,
        natureName: 'Jolly',
      },
      {
        id: 122,
        nickname: '',
        ability: 'filter',
        moves: ['psychic'],
        level: 100,
        natureName: '',
      },
    ]);
  });

  it('names everything it does not take over', () => {
    expect(read(PASTE).notes).toEqual([
      { kind: 'not-used', member: 0, value: 'item' },
      { kind: 'not-used', member: 0, value: 'gender' },
      { kind: 'not-used', member: 0, value: 'shiny' },
      { kind: 'not-used', member: 0, value: 'tera' },
      { kind: 'not-used', member: 0, value: 'evs' },
      { kind: 'not-used', member: 0, value: 'evs' },
      { kind: 'cosmetic', member: 0, value: 'Hidden Power [Ice]' },
      { kind: 'not-used', member: 1, value: 'item' },
      { kind: 'too-many-moves', member: 1, value: 'Fire Fang' },
      { kind: 'not-used', member: 2, value: 'gender' },
    ]);
  });

  it('has a note for every kind of mistake', () => {
    expect(kinds('Vivillon-Polar')).toEqual(['form-replaced:Vivillon-Polar']);
    expect(kinds('Missingno')).toEqual(['unknown-species:Missingno']);
    const pika = (line: string) => kinds(`Pikachu\n${line}`);
    expect(pika('Ability: Flying Sheep')).toEqual(['unknown-ability:Flying Sheep']);
    expect(pika('Ability: No Ability')).toEqual([]);
    expect(pika('- Made Up Move')).toEqual(['unknown-move:Made Up Move']);
    expect(pika('- Thunderbolt / Volt Switch')).toEqual([
      'move-choice:Thunderbolt / Volt Switch',
    ]);
    expect(pika('Sleepy Nature')).toEqual(['unknown-nature:Sleepy']);
    expect(pika('Level: 101')).toEqual(['bad-value:Level: 101']);
    expect(pika('Level: 1e1')).toEqual(['bad-value:Level: 1e1']);
    expect(pika('Happiness: 0')).toEqual(['cosmetic:Happiness: 0']);
    expect(pika('hello there')).toEqual(['unknown-line:hello there']);
    expect(pika('x'.repeat(300))).toEqual([`too-long:${'x'.repeat(40)}`]);
  });

  it('reads at most six members and survives Windows line endings and headers', () => {
    const many = Array.from({ length: 8 }, () => 'Eevee\r\n- Tackle').join('\r\n\r\n');
    const res = read('=== [gen9] Team ===\n\n' + many);
    expect(res.team).toHaveLength(6);
    expect(res.notes.map((n) => n.kind)).toEqual(['too-many-members', 'too-many-members']);
  });

  it('keeps an "@" and brackets inside a nickname', () => {
    expect(read('Me @ home (Pikachu)').team[0]).toMatchObject({ id: 25, nickname: 'Me @ home' });
    expect(read('Bob (M) (Pikachu) (M) @ Leek').team[0]).toMatchObject({ nickname: 'Bob (M)' });
  });

  it('understands the Showdown names of forms', () => {
    const cases: [string, string][] = [
      ['Tauros-Paldea-Blaze', 'tauros-paldea-blaze-breed'],
      ['Ogerpon-Wellspring', 'ogerpon-wellspring-mask'],
      ['Necrozma-Dusk-Mane', 'necrozma-dusk'],
      ['Darmanitan-Galar', 'darmanitan-galar-standard'],
      ['Indeedee-F', 'indeedee-female'],
      ['Landorus', 'landorus-incarnate'],
      ['Landorus-Therian', 'landorus-therian'],
      ['Charizard-Mega-X', 'charizard-mega-x'],
      ['Maushold-Four', 'maushold-family-of-four'],
      ['Type: Null', 'type-null'],
      ['Nidoran-F', 'nidoran-f'],
      ['Nidoran♀', 'nidoran-f'],
      ['Flabébé', 'flabebe'],
      ['Farfetch’d', 'farfetchd'],
      ['ho-oh', 'ho-oh'],
    ];
    for (const [name, slug] of cases) {
      const res = read(name);
      expect(slugOf(res.team[0]?.id ?? 0), name).toBe(slug);
      expect(res.notes, name).toEqual([]);
    }
  });
});

describe('writeShowdown', () => {
  it('writes the text Showdown expects', () => {
    const team: TeamSet[] = [
      {
        id: 25,
        nickname: 'Sparky',
        ability: 'lightning-rod',
        moves: ['thunderbolt', 'volt-switch'],
        level: 50,
        natureName: 'Timid',
      },
      only(250),
      only(645),
      { ...only(10034), nickname: 'Charizard-Mega-X' },
      only(99999),
    ];
    expect(writeShowdown(team, data)).toBe(
      [
        'Sparky (Pikachu)',
        'Ability: Lightning Rod',
        'Level: 50',
        'Timid Nature',
        '- Thunderbolt',
        '- Volt Switch',
        '',
        'Ho-Oh',
        '',
        'Landorus',
        '',
        'Charizard-Mega-X',
      ].join('\n'),
    );
  });

  it('brings every Pokémon, form, move and ability back', () => {
    const ids = [...data.pokemon.map((_, i) => i + 1), ...data.forms.map((f) => f.id)];
    for (const id of ids) {
      expect(read(writeShowdown([only(id)], data)), slugOf(id)).toEqual({
        team: [only(id)],
        notes: [],
      });
    }
    for (const [, slug] of data.moves) {
      const set = { ...only(25), moves: [slug] };
      expect(read(writeShowdown([set], data)).team, slug).toEqual([set]);
    }
    for (const [, slug] of data.abilities) {
      const set = { ...only(25), ability: slug };
      expect(read(writeShowdown([set], data)).team, slug).toEqual([set]);
    }
  });

  it('brings 2,000 random teams back', () => {
    const rng = new SeededRng('showdown');
    const letters = ['a', 'B', ' ', '(', ')', '@', '-', '=', ':', '/', 'ß', '龍', '🔥', '(M)'];
    const pick = <T>(list: readonly T[]): T => list[rng.int(0, list.length - 1)]!;
    for (let i = 0; i < 2000; i++) {
      const team = Array.from({ length: rng.int(1, 6) }, (): TeamSet => {
        const name = Array.from({ length: rng.int(0, 12) }, () => pick(letters)).join('');
        return {
          id: rng.next() < 0.3 ? pick(data.forms).id : rng.int(1, 1025),
          nickname: cleanNickname(name.replace(/\s+/g, ' ')),
          ability: pick(data.abilities)[1],
          moves: [...new Set([pick(data.moves)[1], pick(data.moves)[1]])],
          level: rng.int(1, 100),
          natureName: pick(NATURE_ORDER),
        };
      });
      const text = writeShowdown(team, data);
      expect(read(text), text).toEqual({ team, notes: [] });
    }
  });
});
