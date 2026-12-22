import { TestBed } from '@angular/core/testing';
import { SPECIES_NAMES_DE_LOADER, SpeciesNamesService } from '../api/species-names';
import { I18nService } from '../i18n/i18n.service';

const NAMES: Record<number, readonly [slug: string, de: string]> = {
  1: ['bulbasaur', 'Bisasam'],
  4: ['charmander', 'Glumanda'],
  5: ['charmeleon', 'Glutexo'],
  6: ['charizard', 'Glurak'],
  7: ['squirtle', 'Schiggy'],
  25: ['pikachu', 'Pikachu'],
  152: ['chikorita', 'Endivie'],
};

/** Provider: a small German name list instead of the fetched one. */
export const GERMAN_NAMES_PROVIDER = {
  provide: SPECIES_NAMES_DE_LOADER,
  useValue: () => {
    const ids = Array.from({ length: 152 }, (_, i) => NAMES[i + 1] ?? ['', '']);
    return Promise.resolve({
      slugs: ids.map((n) => n[0]),
      de: ids.map((n) => n[1]),
      moves: {},
      abilities: {},
    });
  },
};

/** Switch the UI to German and wait for the names. Specs clear `pv:locale` afterwards. */
export async function useGerman(): Promise<void> {
  const names = TestBed.inject(SpeciesNamesService);
  await TestBed.inject(I18nService).set('de');
  if (!(await names.load())) throw new Error('German names did not load');
}
