import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import namesDe from '../../../../public/data/species-names-de.json';
import { localNameKeys } from '../../core/utils/search';
import { TRAITS } from '../../game/modes/daybook/page.testing';
import { loaders } from './daybook.testing';
import { SpeciesSearchComponent, editDistance, suggestSpecies } from './species-search';

const find = (query: string) =>
  suggestSpecies(TRAITS, query, (e) => localNameKeys(namesDe.de[e.id - 1] ?? ''));
const ids = (query: string) => find(query).hits.map((m) => m.id);

describe('suggestSpecies', () => {
  it('finds both languages, at most eight', () => {
    expect(ids('Glurak')[0]).toBe(6);
    expect(ids('chariz')[0]).toBe(6);
    expect(ids('a')).toHaveLength(8);
    expect(ids('25')).toEqual([]);
    expect(ids('#25')).toEqual([]);
  });

  it('counts a form as its species', () => {
    expect(ids('Mega Charizard')).toContain(6);
    expect(ids('Alola-Vulpix')).toContain(37);
    expect(ids('Deoxys Attack')).toEqual([386]);
    expect(ids('Meganium')[0]).toBe(154);
  });

  it('highlights the exact name, and neither Nidoran', () => {
    const mew = find('mew');
    expect(mew.hits[mew.highlight]?.id).toBe(151);
    expect(ids('nidoran')).toEqual(expect.arrayContaining([29, 32]));
    expect(find('nidoran').highlight).toBe(-1);
  });

  it('offers a near miss without submitting it', () => {
    expect(editDistance('pikahcu', 'pikachu')).toBe(1);
    expect(find('pikahcu')).toMatchObject({ hits: [], highlight: -1 });
    expect(find('pikahcu').didYouMean?.id).toBe(25);
    expect(find('zzzzzzzz').didYouMean).toBeNull();
  });
});

describe('SpeciesSearchComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: loaders().providers }));

  const mount = async (tried: number[] = []) => {
    const fixture = TestBed.createComponent(SpeciesSearchComponent);
    fixture.componentRef.setInput('entries', TRAITS);
    fixture.componentRef.setInput('tried', tried);
    const picked: number[] = [];
    fixture.componentInstance.pick.subscribe((id) => picked.push(id));
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const input = el.querySelector('input')!;
    const type = async (value: string) => {
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const press = async (key: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      await fixture.whenStable();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    };
    return { el, input, picked, type, press, submit };
  };

  it('picks with the arrows and Enter and clears the field', async () => {
    const { input, picked, type, press, submit } = await mount();
    await type('char');
    expect(input.getAttribute('aria-expanded')).toBe('true');
    await press('ArrowDown');
    await submit();
    expect(picked).toEqual([5]);
    expect(input.value).toBe('');
    expect(input.getAttribute('aria-expanded')).toBe('false');
  });

  it('shows a tried species as disabled and ignores it', async () => {
    const { el, picked, type, submit } = await mount([25]);
    await type('pikachu');
    expect(el.querySelector('[role=option]')!.getAttribute('aria-disabled')).toBe('true');
    await submit();
    expect(picked).toEqual([]);
  });

  it('clears with Escape and says when nothing is found', async () => {
    const { el, input, type, press } = await mount();
    await type('qqqq');
    expect(el.textContent).toContain('No Pokémon found');
    await press('Escape');
    expect(input.value).toBe('');
  });
});
