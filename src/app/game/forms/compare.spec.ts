import { describe, expect, it } from 'vitest';
import shipped from '../../../../public/data/forms.json';
import { parseForms, type FormSpecies } from '../../core/api/form-index';
import { diffForms, filterForms, type FormQuery } from './compare';

const forms = parseForms(shipped);
const species = (slug: string): FormSpecies => forms.find((e) => e.slug === slug)!;
const form = (slug: string, own: string) => species(slug).forms.find((f) => f.slug === own)!;
const find = (query: Partial<FormQuery>) =>
  filterForms(forms, { text: '', kind: null, type: null, gen: null, ...query }).map((e) => e.slug);

describe('diffForms', () => {
  it('lists what Mega Charizard X changes', () => {
    const diff = diffForms(species('charizard').base, form('charizard', 'charizard-mega-x'));
    expect(diff.stats).toEqual([0, 46, 33, 21, 0, 0]);
    expect(diff.total).toBe(100);
    expect(diff.typesChanged).toBe(true);
    expect(diff.newlyWeak).toEqual(['ground', 'dragon']);
    expect(diff.noLongerWeak).toEqual(['water', 'electric']);
    expect(diff.newlyResisted).toEqual(['electric']);
  });

  it('sees the only weakness of Wash Rotom as new', () => {
    const diff = diffForms(species('rotom').base, form('rotom', 'rotom-wash'));
    expect(diff.newlyWeak).toEqual(['grass']);
  });
});

describe('filterForms', () => {
  it('finds by German and English form name, region and number', () => {
    expect(find({ text: 'Mega Glurak' })).toEqual(['charizard']);
    expect(find({ text: 'mega charizard' })).toEqual(['charizard']);
    expect(find({ text: '#6' })).toEqual(['charizard']);
    expect(find({ text: 'alola' })).toContain('raichu');
  });

  it('combines kind, type and generation', () => {
    expect(find({ kind: 'primal' })).toEqual(['kyogre', 'groudon']);
    const iceFromKanto = find({ kind: 'regional', gen: 1, type: 'ice' });
    expect(iceFromKanto).toContain('vulpix');
    expect(iceFromKanto).not.toContain('raichu');
    expect(find({ text: 'no such thing' })).toEqual([]);
  });
});
