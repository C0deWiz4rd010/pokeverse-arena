import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GERMAN_BUNDLE_LOADER,
  type GermanBundle,
  I18nService,
  READY_TIMEOUT_MS,
  detectLocale,
  interpolate,
  tr,
  trNum,
} from './i18n.service';
import { TranslatePipe } from './translate.pipe';
import { I18nFormat } from './i18n-format';
import { ToastService } from '../ui/toast/toast.service';

/** A service whose German dictionary comes from `loader` (to simulate slow / failing networks). */
function withLoader(loader: () => Promise<GermanBundle>): I18nService {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [{ provide: GERMAN_BUNDLE_LOADER, useValue: loader }],
  });
  return TestBed.inject(I18nService);
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (v: T) => void;
  reject: (e: unknown) => void;
} {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const TINY: GermanBundle = {
  DE: { Legend: 'Legende', 'Great Ball': 'Superball', 'Throw {0}': '{0} werfen' },
  DE_PATTERNS: [
    ['Alpha {}', 'Ein {}'],
    ['Beta {}', 'Bee {}'],
    ['Gamma {}', 'Zeh {}'],
  ],
};

describe('i18n helpers', () => {
  it('picks German only for de-* browsers', async () => {
    expect(detectLocale(['de-DE', 'en'])).toBe('de');
    expect(detectLocale(['DE'])).toBe('de');
    expect(detectLocale(['en-US'])).toBe('en');
    expect(detectLocale(['fr'])).toBe('en');
    expect(detectLocale(undefined)).toBe('en');
  });

  it('interpolates indexed and named slots and leaves unknown ones alone', async () => {
    expect(interpolate('Lv{0} · {1}', [5, 'x'])).toBe('Lv5 · x');
    expect(interpolate('{a}–{b}', { a: 1, b: 2 })).toBe('1–2');
    expect(interpolate('keep {9}', [1])).toBe('keep {9}');
    expect(interpolate('plain')).toBe('plain');
  });
});

describe('I18nService', () => {
  let i18n: I18nService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    i18n = TestBed.inject(I18nService);
  });

  it('returns the English source text in English', async () => {
    await i18n.set('en');
    expect(i18n.t('Battle Log')).toBe('Battle Log');
    expect(i18n.t('Lv{0}', [7])).toBe('Lv7');
  });

  it('translates exact keys and fills indexed slots in German', async () => {
    await i18n.set('de');
    expect(i18n.t('Battle Log')).toBe('Kampfprotokoll');
    expect(i18n.t('Lv{0}', [7])).toBe('Lv7');
    expect(i18n.t('Floor {0} of {1}', [2, 9])).toBe('Etage 2 von 9');
  });

  it('falls back to English for unknown text', async () => {
    await i18n.set('de');
    expect(i18n.t('A string nobody translated yet')).toBe('A string nobody translated yet');
  });

  it('matches sentence patterns and translates the captured pieces', async () => {
    await i18n.set('de');
    expect(i18n.t('Pikachu fell asleep!')).toBe('Pikachu ist eingeschlafen!');
    // the captured stat name is itself translated
    expect(i18n.t('Pikachu’s Attack fell!'.replace('’', "'"))).toBe(
      'Angriff von Pikachu ist gesunken!',
    );
  });

  it('translates both sides of a "Speaker: line" sentence', async () => {
    await i18n.set('de');
    expect(i18n.t('Prof. Oak: Take one of these three partners — choose well!')).toContain(
      'Prof. Eich',
    );
  });

  it('persists the choice and updates the document language', async () => {
    await i18n.set('de');
    expect(localStorage.getItem('pv:locale')).toBe('de');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('de');
    await i18n.toggle();
    expect(i18n.locale()).toBe('en');
  });

  it('fills named slots of a whole-sentence key in both languages', async () => {
    const key = 'Dead even at {p}–{r}. Today we settle it.';
    expect(i18n.t(key, { p: 3, r: 3 })).toBe('Dead even at 3–3. Today we settle it.');
    await i18n.set('de');
    expect(i18n.t(key, { p: 3, r: 3 })).toBe('Gleichstand bei 3–3. Heute entscheiden wir es.');
  });
});

describe('I18nService — memo (core-13)', () => {
  beforeEach(() => localStorage.clear());

  it('a phrase first seen deep inside a sentence is still translated on its own', async () => {
    const i18n = withLoader(() => Promise.resolve(TINY));
    await i18n.set('de');
    // "Gamma xy" is reached at depth 2 here, where recursion stops …
    expect(i18n.t('Alpha Beta Gamma xy')).toBe('Ein Bee Gamma xy');
    // … which must not poison the top-level lookup
    expect(i18n.t('Gamma xy')).toBe('Zeh xy');
    expect(i18n.t('Beta Gamma xy')).toBe('Bee Zeh xy');
  });
});

describe('I18nService — loading the German dictionary (core-14)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.useRealTimers());

  it('stays English, keeps the old choice and explains when German cannot be loaded', async () => {
    const loader = vi.fn((): Promise<GermanBundle> => Promise.reject(new Error('offline')));
    const i18n = withLoader(loader);
    localStorage.setItem('pv:locale', 'en');
    expect(await i18n.set('de')).toBe(false);
    expect(i18n.locale()).toBe('en');
    expect(i18n.loadFailed()).toBe('de');
    expect(i18n.pending()).toBeNull();
    expect(localStorage.getItem('pv:locale')).toBe('en');
    TestBed.tick();
    expect(document.documentElement.lang).toBe('en');
    const toasts = TestBed.inject(ToastService).toasts();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.title).toBe('Deutsch ist gerade nicht verfügbar');
    expect(toasts[0]!.kind).toBe('error');

    // the next switch tries again
    loader.mockImplementation(() => Promise.resolve(TINY));
    expect(await i18n.toggle()).toBe(true);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(i18n.locale()).toBe('de');
    expect(i18n.loadFailed()).toBeNull();
    expect(i18n.t('Legend')).toBe('Legende');
    expect(localStorage.getItem('pv:locale')).toBe('de');
  });

  it('the toast action retries the switch', async () => {
    const loader = vi.fn((): Promise<GermanBundle> => Promise.reject(new Error('offline')));
    const i18n = withLoader(loader);
    await i18n.set('de');
    loader.mockImplementation(() => Promise.resolve(TINY));
    const toasts = TestBed.inject(ToastService);
    toasts.act(toasts.toasts()[0]!.id);
    await vi.waitFor(() => expect(i18n.locale()).toBe('de'));
  });

  it('a stored German choice that fails at start falls back to English but stays stored', async () => {
    localStorage.setItem('pv:locale', 'de');
    const i18n = withLoader(() => Promise.reject(new Error('chunk missing')));
    await i18n.ready();
    expect(i18n.locale()).toBe('en');
    expect(i18n.loadFailed()).toBe('de');
    expect(localStorage.getItem('pv:locale')).toBe('de'); // retried on the next start
  });

  it('ready() gives up after the timeout and German arrives later', async () => {
    vi.useFakeTimers();
    localStorage.setItem('pv:locale', 'de');
    const chunk = deferred<GermanBundle>();
    const i18n = withLoader(() => chunk.promise);
    let started = false;
    void i18n.ready().then(() => (started = true));
    await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS - 1);
    expect(started).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(started).toBe(true);
    // the app renders honestly in English meanwhile
    expect(i18n.locale()).toBe('en');
    expect(i18n.pending()).toBe('de');
    chunk.resolve(TINY);
    await vi.waitFor(() => expect(i18n.locale()).toBe('de'));
    expect(i18n.pending()).toBeNull();
    expect(i18n.t('Legend')).toBe('Legende');
  });

  it('stores nothing when the dictionary arrives after the app is gone', async () => {
    const chunk = deferred<GermanBundle>();
    const switching = withLoader(() => chunk.promise).set('de');
    TestBed.resetTestingModule();
    chunk.resolve(TINY);
    expect(await switching).toBe(false);
    expect(localStorage.getItem('pv:locale')).toBeNull();
  });

  it('ready() resolves as soon as German is there', async () => {
    localStorage.setItem('pv:locale', 'de');
    const i18n = withLoader(() => Promise.resolve(TINY));
    await i18n.ready();
    expect(i18n.locale()).toBe('de');
  });

  it('switching back to English while German loads wins', async () => {
    const chunk = deferred<GermanBundle>();
    const i18n = withLoader(() => chunk.promise);
    const toGerman = i18n.set('de');
    expect(await i18n.set('en')).toBe(true);
    chunk.resolve(TINY);
    expect(await toGerman).toBe(false);
    expect(i18n.locale()).toBe('en');
    expect(localStorage.getItem('pv:locale')).toBe('en');
  });
});

describe('I18nService — plurals (core-15)', () => {
  let i18n: I18nService;
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    i18n = TestBed.inject(I18nService);
  });

  it('picks the English form by count and formats the number', () => {
    const r = (n: number) => i18n.plural(n, '{0} result', '{0} results');
    expect(r(0)).toBe('0 results');
    expect(r(1)).toBe('1 result');
    expect(r(2)).toBe('2 results');
    expect(r(1025)).toBe('1,025 results');
  });

  it('translates the chosen form in German (0 / 1 / 2) with a decimal comma', async () => {
    await i18n.set('de');
    const r = (n: number) => i18n.plural(n, '{0} result', '{0} results');
    expect(r(0)).toBe('0 Ergebnisse');
    expect(r(1)).toBe('1 Ergebnis');
    expect(r(2)).toBe('2 Ergebnisse');
    expect(r(1025)).toBe('1.025 Ergebnisse');
    expect(i18n.pluralCategory(1)).toBe('one');
    expect(i18n.pluralCategory(0)).toBe('other');
  });

  it('lets the caller fill every slot, or use {count} with a record', async () => {
    const key = (n: number) =>
      i18n.plural(n, 'Catch chance {0}% · {1} ball left', 'Catch chance {0}% · {1} balls left', [
        33,
        n,
      ]);
    expect(key(1)).toBe('Catch chance 33% · 1 ball left');
    await i18n.set('de');
    expect(key(1)).toBe('Fangchance 33 % · noch 1 Ball');
    expect(key(5)).toBe('Fangchance 33 % · noch 5 Bälle');
    expect(i18n.plural(2, '{count} x', '{count} xs', { other: 'y' })).toBe('2 xs');
  });
});

describe('I18nService — translated params (a11y-i18n-04)', () => {
  let i18n: I18nService;
  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    i18n = TestBed.inject(I18nService);
    await i18n.set('de');
  });

  it('leaves plain params alone by default (backward compatible)', () => {
    expect(i18n.t('{0} pts to {1}', [5, 'Legend'])).toBe('5 Pkt. bis Legend');
  });

  it('translates params marked with tr(), also nested messages', () => {
    expect(i18n.t('{0} pts to {1}', [5, tr('Legend')])).toBe('5 Pkt. bis Legende');
    expect(i18n.t('Throw {0}', [tr('Great Ball')])).toBe('Superball werfen');
    expect(i18n.t('{0} lifts the trophy', [tr('Lv{0}', [5])])).toBe('Lv5 stemmt den Pokal');
  });

  it('translates the params selected by the third argument', () => {
    expect(i18n.t('{0} pts to {1}', [5, 'Legend'], true)).toBe('5 Pkt. bis Legende');
    expect(i18n.t('{0} pts to {1}', ['Legend', 'Legend'], [1])).toBe('Legend Pkt. bis Legende');
    expect(i18n.t('Throw {0}', { 0: 'Great Ball' }, ['0'])).toBe('Superball werfen');
  });

  it('formats trNum() params for the locale', async () => {
    expect(i18n.t('Lv{0}', [trNum(1234.5)])).toBe('Lv1.234,5');
    await i18n.set('en');
    expect(i18n.t('Lv{0}', [trNum(1234.5)])).toBe('Lv1,234.5');
    expect(i18n.t('Lv{0}', [tr('Legend')])).toBe('LvLegend');
  });
});

describe('I18nFormat — sentence parts (a11y-i18n-06)', () => {
  it('splits the translated sentence at its slots for rich text', async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    const i18n = TestBed.inject(I18nService);
    const fmt = TestBed.inject(I18nFormat);
    expect(fmt.parts('{0} lifts the trophy', ['Ash'])).toEqual([
      { text: 'Ash', slot: '0' },
      { text: ' lifts the trophy', slot: null },
    ]);
    await i18n.set('de');
    expect(fmt.parts('{0} pts to {1}', [5, tr('Legend')])).toEqual([
      { text: '5', slot: '0' },
      { text: ' Pkt. bis ', slot: null },
      { text: 'Legende', slot: '1' },
    ]);
    expect(fmt.parts('Missed — {0}')).toEqual([{ text: 'Daneben – {0}', slot: null }]);
  });
});

describe('I18nService / I18nFormat — numbers and dates (a11y-i18n-07)', () => {
  let i18n: I18nService;
  let fmt: I18nFormat;
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    i18n = TestBed.inject(I18nService);
    fmt = TestBed.inject(I18nFormat);
  });

  it('formats numbers and percentages per locale', async () => {
    expect(i18n.formatNumber(1234.5)).toBe('1,234.5');
    expect(i18n.formatNumber(0.66, { maximumFractionDigits: 1 })).toBe('0.7');
    expect(fmt.percent(0.255)).toBe('26%');
    await i18n.set('de');
    expect(i18n.formatNumber(1234.5)).toBe('1.234,5');
    expect(i18n.formatNumber(0.66, { maximumFractionDigits: 1 })).toBe('0,7');
    expect(fmt.percent(0.255)).toBe('26 %');
  });

  it('formats dates; a YYYY-MM-DD key stays that calendar day', async () => {
    expect(fmt.date('2026-12-04')).toBe('4 Dec 2026');
    expect(fmt.date('not a date')).toBe('');
    expect(fmt.relative(-1, 'day')).toBe('yesterday');
    expect(fmt.list(['Fire', 'Water', 'Grass'])).toBe('Fire, Water and Grass');
    await i18n.set('de');
    expect(fmt.date('2026-12-04')).toBe('04.12.2026');
    expect(fmt.date(Date.UTC(2026, 11, 4, 12), { dateStyle: 'long', timeZone: 'UTC' })).toBe(
      '4. Dezember 2026',
    );
    expect(fmt.relative(-1, 'day')).toBe('gestern');
    expect(fmt.list(['Feuer', 'Wasser', 'Pflanze'])).toBe('Feuer, Wasser und Pflanze');
  });
});

describe('TranslatePipe', () => {
  it('translates strings, passes numbers through and blanks null', async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    const i18n = TestBed.inject(I18nService);
    const pipe = TestBed.runInInjectionContext(() => new TranslatePipe());
    await i18n.set('de');
    expect(pipe.transform('Close')).toBe('Schließen');
    expect(pipe.transform(42)).toBe('42');
    expect(pipe.transform(null)).toBe('');
    expect(pipe.transform('Lv{0}', [3])).toBe('Lv3');
  });
});
