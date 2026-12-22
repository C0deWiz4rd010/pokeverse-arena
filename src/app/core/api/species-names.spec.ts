import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GERMAN_BUNDLE_LOADER, I18nService } from '../i18n/i18n.service';
import {
  SPECIES_NAMES_DE_LOADER,
  SpeciesNamePipe,
  SpeciesNamesService,
  fetchGermanSpeciesNames,
} from './species-names';

const LIST = {
  de: ['Glurak', 'Pantimos', 'Mähikel', ''],
  slugs: ['charizard', 'mr-mime', 'skiddo', 'x'],
  moves: { flamethrower: 'Flammenwurf', rest: 'Erholung' },
  abilities: { 'solar-power': 'Solarkraft' },
};
const BUNDLE = {
  DE: { Battle: 'Kampf', Rest: 'Rast' },
  DE_PATTERNS: [
    ['Go, {}!', 'Los, {}!'],
    ['{user} used {move}!', '{user} setzt {move} ein!'],
  ] as const,
};

describe('SpeciesNamesService', () => {
  let loader: ReturnType<typeof vi.fn<() => Promise<typeof LIST>>>;

  beforeEach(() => {
    localStorage.setItem('pv:locale', 'en');
    loader = vi.fn(() => Promise.resolve(LIST));
    TestBed.configureTestingModule({
      providers: [
        { provide: SPECIES_NAMES_DE_LOADER, useValue: loader },
        { provide: GERMAN_BUNDLE_LOADER, useValue: () => Promise.resolve(BUNDLE) },
      ],
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  async function german() {
    const names = TestBed.inject(SpeciesNamesService);
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    TestBed.tick();
    await vi.waitFor(() => expect(names.loaded()).toBe(true));
    return { names, i18n };
  }

  it('never downloads the names for an English UI', () => {
    const names = TestBed.inject(SpeciesNamesService);
    TestBed.tick();
    expect(loader).not.toHaveBeenCalled();
    expect(names.name('mr-mime')).toBe('Mr Mime');
  });

  it('shows and finds German names, and falls back to English for forms', async () => {
    const { names, i18n } = await german();
    expect(names.name('charizard')).toBe('Glurak');
    expect(names.name('charizard-mega-x')).toBe('Charizard Mega X');
    expect(names.name('x')).toBe('X');
    expect(names.searchKeys(3)).toEqual(['mahikel', 'maehikel']);
    expect(names.slugFor('Maehikel')).toBe('skiddo');
    expect(names.slugFor('nobody')).toBeNull();
    expect(names.slugFor('')).toBeNull();
    expect(names.move('flamethrower')).toBe('Flammenwurf');
    expect(names.move('air-slash')).toBe('Air Slash');
    const pipe = TestBed.runInInjectionContext(() => new SpeciesNamePipe());
    expect(pipe.transform('mr-mime')).toBe('Pantimos');
    expect(pipe.transform(null)).toBe('');
    await i18n.set('en');
    expect(pipe.transform('mr-mime')).toBe('Mr Mime');
  });

  it('translates names inside sentences, also ones asked for before the list arrived', async () => {
    const i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    expect(i18n.t('Go, Mr Mime!')).toBe('Los, Mr Mime!');
    await german();
    expect(i18n.t('Go, Mr Mime!')).toBe('Los, Pantimos!');
    expect(i18n.t('Charizard used Flamethrower!')).toBe('Glurak setzt Flammenwurf ein!');
    // On its own a move name may be an ordinary word.
    expect(i18n.t('Rest')).toBe('Rast');
    expect(i18n.t('Charizard used Rest!')).toBe('Glurak setzt Erholung ein!');
    expect(i18n.t('Solar Power')).toBe('Solarkraft');
    expect(i18n.t('Battle')).toBe('Kampf');
  });

  it('retries after a failed download', async () => {
    loader.mockRejectedValueOnce(new Error('offline'));
    const names = TestBed.inject(SpeciesNamesService);
    expect(await names.load()).toBe(false);
    expect(await names.load()).toBe(true);
  });

  it('rejects a broken file', async () => {
    const reply = (ok: boolean, body: unknown) =>
      vi.stubGlobal('fetch', () => Promise.resolve({ ok, status: 500, json: async () => body }));
    reply(true, LIST);
    expect(await fetchGermanSpeciesNames()).toEqual(LIST);
    reply(true, ['Glurak']);
    await expect(fetchGermanSpeciesNames()).rejects.toThrow('format');
    reply(false, LIST);
    await expect(fetchGermanSpeciesNames()).rejects.toThrow('500');
  });
});
