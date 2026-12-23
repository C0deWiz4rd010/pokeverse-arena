import { describe, expect, it } from 'vitest';
import { POKEMON_TYPES, type PokemonType } from '../../core/utils/type-chart';
import { TYPE_COLOURS, crestOf, crestSvg } from './crest';

const mon = (id: number, ...types: PokemonType[]) => ({ id, types });
const team = [mon(6, 'fire', 'flying'), mon(9, 'water'), mon(38, 'fire'), mon(149, 'flying')];

describe('team crest', () => {
  it('is the same for the same Pokémon in any order', () => {
    const spec = crestOf(team);
    expect(crestOf([...team].reverse())).toEqual(spec);
    expect(crestOf(team.map((m) => ({ ...m })))).toEqual(spec);
  });

  it('shows the two most frequent types', () => {
    const spec = crestOf(team);
    expect([...spec.colours].sort()).toEqual(['fire', 'flying']);
    expect(spec.charge).toBe(spec.colours[0]);
  });

  it('finds a second colour for a team of one type', () => {
    for (const type of POKEMON_TYPES) {
      const [first, second] = crestOf([mon(1, type)]).colours;
      expect(first).toBe(type);
      expect(second).not.toBe(type);
    }
  });

  it('differs between teams and copes with an empty one', () => {
    const looks = new Set(
      Array.from({ length: 200 }, (_, i) => {
        const { shape, division } = crestOf([mon(i + 1, 'bug')]);
        return `${shape}/${division}`;
      }),
    );
    expect(looks.size).toBe(24);
    expect(crestOf([]).colours[0]).toBe('normal');
  });

  it('draws a valid SVG for every look', () => {
    for (let shape = 0; shape < 4; shape++) {
      for (let division = 0; division < 6; division++) {
        const spec = { ...crestOf(team), shape, division };
        const doc = new DOMParser().parseFromString(
          crestSvg(spec, '<path d="M1 1"/>'),
          'image/svg+xml',
        );
        expect(doc.querySelector('parsererror')).toBeNull();
        expect(doc.documentElement.outerHTML).not.toContain('undefined');
      }
    }
  });

  it('uses the type colours of the theme', async () => {
    const specifier = 'node:fs';
    const fs = (await import(/* @vite-ignore */ specifier)) as {
      readFileSync(path: string, encoding: string): string;
    };
    const theme = fs.readFileSync('src/styles/theme.scss', 'utf8');
    for (const type of POKEMON_TYPES) {
      expect(theme).toContain(`--type-${type}: ${TYPE_COLOURS[type]};`);
    }
  });
});
