import {
  DestroyRef,
  Injectable,
  InjectionToken,
  Injector,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { safeGet, safeSet } from '../storage/safe-storage';
import { ToastService } from '../ui/toast/toast.service';
import {
  I18nNumber,
  I18nText,
  interpolate,
  trNum,
  type I18nParams,
  type ParamResolver,
  type TranslateParams,
} from './i18n-params';
import type { GermanBundle, Translator } from './translator';

export {
  I18nNumber,
  I18nText,
  interpolate,
  tr,
  trNum,
  type I18nParams,
  type TranslateParams,
} from './i18n-params';

export type Locale = 'en' | 'de';
export const LOCALES: readonly {
  readonly code: Locale;
  readonly label: string;
  readonly short: string;
}[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'de', label: 'Deutsch', short: 'DE' },
];

/** BCP 47 tags for `Intl` — British English matches the app's spelling ("paralysed"). */
export const INTL_LOCALE: Readonly<Record<Locale, string>> = { en: 'en-GB', de: 'de-DE' };

const STORAGE_KEY = 'pv:locale';
/** App start never waits longer than this for the German dictionary; it re-renders when it arrives. */
export const READY_TIMEOUT_MS = 2500;

export type { GermanBundle } from './translator';

/** Loads the German dictionary chunk; a token so specs can simulate a slow or failing network. */
export const GERMAN_BUNDLE_LOADER = new InjectionToken<() => Promise<GermanBundle>>(
  'GERMAN_BUNDLE_LOADER',
  { providedIn: 'root', factory: () => () => import('./de.bundle') },
);

/** The browser's preferred language, narrowed to what the app ships. */
export function detectLocale(languages: readonly string[] | undefined): Locale {
  const first = (languages?.[0] ?? '').toLowerCase();
  return first.startsWith('de') ? 'de' : 'en';
}

function wantsTranslation(translate: TranslateParams | undefined, slot: string): boolean {
  if (translate === true) return true;
  return Array.isArray(translate) && translate.some((k) => String(k) === slot);
}

/** Plain numbers become locale-formatted markers (plural counts and their neighbours). */
function formatNumbers(params: I18nParams): I18nParams {
  if (Array.isArray(params))
    return (params as readonly unknown[]).map((v) => (typeof v === 'number' ? trNum(v) : v));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(params)) out[k] = typeof v === 'number' ? trNum(v) : v;
  return out;
}

/**
 * Light-weight, gettext-style translation. The English source text *is* the key;
 * German lives in `de.*.ts`. Anything not translated falls back to the English text,
 * so partially translated screens degrade gracefully. Sentences with dynamic parts
 * (`{} fell asleep!`) are matched through patterns, and their captured pieces
 * (names, stats) are translated recursively. See docs/i18n.md for the full API.
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly injector = inject(Injector);
  private readonly loader = inject(GERMAN_BUNDLE_LOADER);

  /**
   * The language the UI is shown in. It only becomes `'de'` once the German dictionary is
   * loaded, so `<html lang>`, the language button and the text always agree.
   */
  readonly locale = signal<Locale>('en');
  readonly isGerman = computed(() => this.locale() === 'de');
  /** A language that was asked for and is still loading (`null` when idle) — for a busy hint. */
  readonly pending = signal<Locale | null>(null);
  /** The language whose dictionary failed to load last (offline, chunk missing), else `null`. */
  readonly loadFailed = signal<Locale | null>(null);
  /** `Intl` tag of the active language (`'en-GB'` / `'de-DE'`). */
  readonly intlLocale = computed(() => INTL_LOCALE[this.locale()]);

  /** German lookup engine + dictionary, loaded lazily; a signal so views re-render when it arrives. */
  private readonly translator = signal<Translator | null>(null);
  /** Bumped when translations change without a locale switch (the Pokémon names arrived). */
  readonly revision = signal(0);
  private names: readonly [ReadonlyMap<string, string>, ReadonlyMap<string, string>] | null = null;
  private loading: Promise<boolean> | null = null;
  /** The language most recently asked for; a slower, older request must not override it. */
  private requested: Locale;
  private switching: Promise<boolean> | null = null;
  private destroyed = false;
  private readonly formatters = new Map<string, unknown>();

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));
    effect(() => {
      const loc = this.locale();
      if (typeof document !== 'undefined') document.documentElement.lang = loc;
    });
    this.requested = this.initial();
    // A stored/browser preference for German is applied as soon as the dictionary arrives.
    if (this.requested === 'de') void this.switchTo('de', false);
  }

  /**
   * Resolves once the requested language is ready — or after `timeoutMs`, so app start never
   * hangs on a slow connection (the view re-renders in German when the dictionary arrives).
   */
  ready(timeoutMs = READY_TIMEOUT_MS): Promise<void> {
    const switching = this.switching;
    if (!switching) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      void switching.then(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  /**
   * Switches the language and remembers the choice. Resolves `true` once it is active, `false`
   * when German could not be loaded (the UI then stays in the previous language, the choice is
   * not saved, a toast explains why, and the next switch tries again) or a newer switch won.
   */
  set(locale: Locale): Promise<boolean> {
    return this.switchTo(locale, true);
  }

  toggle(): Promise<boolean> {
    return this.set(this.locale() === 'de' ? 'en' : 'de');
  }

  private switchTo(locale: Locale, persist: boolean): Promise<boolean> {
    this.requested = locale;
    if (locale === 'en') {
      this.pending.set(null);
      this.switching = null;
      this.locale.set('en');
      if (persist) safeSet(STORAGE_KEY, 'en');
      return Promise.resolve(true);
    }
    this.pending.set(locale);
    const run: Promise<boolean> = this.load().then((ok) => {
      // The app is gone: a dictionary that arrives now must not change the stored choice.
      if (this.destroyed) return false;
      // A newer switch took over: it applies (or reports) the outcome, not this one.
      if (this.switching !== run) return ok && this.requested === locale;
      this.switching = null;
      this.pending.set(null);
      if (!ok) {
        this.loadFailed.set(locale);
        this.reportLoadFailure();
        return false;
      }
      this.loadFailed.set(null);
      this.locale.set(locale);
      if (persist) safeSet(STORAGE_KEY, locale);
      return true;
    });
    this.switching = run;
    return run;
  }

  private load(): Promise<boolean> {
    if (this.translator()) return Promise.resolve(true);
    return (this.loading ??= Promise.all([this.loader(), import('./translator')]).then(
      ([bundle, engine]) => {
        const translator = new engine.Translator(bundle);
        if (this.names) translator.setNames(...this.names);
        this.translator.set(translator);
        return true;
      },
      () => {
        this.loading = null; // offline / chunk missing: retry on the next switch
        return false;
      },
    ));
  }

  /** German is unavailable, so the message itself is German (the user asked for German). */
  private reportLoadFailure(): void {
    this.injector.get(ToastService).show({
      title: 'Deutsch ist gerade nicht verfügbar', // i18n-ignore
      text: 'Das Wörterbuch konnte nicht geladen werden (offline?). Die App bleibt vorerst auf Englisch.', // i18n-ignore
      icon: 'triangle-alert',
      kind: 'error',
      action: { label: 'Erneut versuchen', run: () => void this.set('de') }, // i18n-ignore
    });
  }

  /* ------------------------------------------------------------------ text */

  /**
   * Translate `text` and fill its slots (reads the locale signal, so templates/computeds re-run
   * on a switch). Parameters are inserted as they are, except {@link tr} / {@link trNum} markers
   * and the plain strings selected by `translate` (`true` = all, or slot indexes/names).
   */
  t(text: string, params?: I18nParams, translate?: TranslateParams): string {
    return interpolate(this.template(text), params, this.paramResolver(translate));
  }

  /**
   * Plural-aware translation via `Intl.PluralRules`: picks the English `one` or `other` form for
   * `count` in the active language and translates that form (each form is its own dictionary
   * key). Without `params`, `{0}` is the count; with `params` you fill every slot yourself (add
   * `{count}` to a record to get the count). Plain numbers are formatted for the locale.
   *
   * `i18n.plural(n, '{0} result', '{0} results')` → „1 Ergebnis“ / „1.025 Ergebnisse“.
   */
  plural(
    count: number,
    one: string,
    other: string,
    params?: I18nParams,
    translate?: TranslateParams,
  ): string {
    const form = this.pluralCategory(count) === 'one' ? one : other;
    let filled: I18nParams;
    if (params === undefined) filled = [trNum(count)];
    else if (Array.isArray(params)) filled = formatNumbers(params);
    else filled = formatNumbers({ count, ...params });
    return this.t(form, filled, translate);
  }

  /** `Intl.PluralRules` category of `count` in the active language (`'one'`, `'other'` …). */
  pluralCategory(count: number): Intl.LDMLPluralRule {
    return this.intl('plural', undefined, (l) => new Intl.PluralRules(l)).select(count);
  }

  /* ------------------------------------------------------------- formatting */

  /** `1234.5` → „1,234.5“ / „1.234,5“. */
  formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
    return this.intl('number', options, (l) => new Intl.NumberFormat(l, options)).format(value);
  }

  /**
   * One cached `Intl` object per active locale, kind and options (reads the locale signal).
   * Low-level: shared with {@link I18nFormat}, which holds the date/percent/list helpers.
   */
  intl<T>(kind: string, options: object | undefined, make: (locale: string) => T): T {
    const tag = this.intlLocale();
    const key = `${tag}|${kind}|${options ? JSON.stringify(options) : ''}`;
    let f = this.formatters.get(key) as T | undefined;
    if (f === undefined) {
      if (this.formatters.size > 200) this.formatters.clear();
      f = make(tag);
      this.formatters.set(key, f);
    }
    return f;
  }

  /* -------------------------------------------------------------- internals */

  /** The translated template for `text`, slots unfilled (English when German is not active). */
  template(text: string): string {
    this.revision();
    const german = this.locale() === 'de' ? this.translator() : null;
    return german ? german.translate(text) : text;
  }

  /** German Pokémon/ability and move names by English display name; `t()` then knows them in sentences. */
  setGameNames(names: ReadonlyMap<string, string>, moves: ReadonlyMap<string, string>): void {
    this.names = [names, moves];
    this.translator()?.setNames(names, moves);
    this.revision.update((r) => r + 1);
  }

  /** How `t()` turns slot values into text (markers, `translate` selection); used by {@link I18nFormat.parts}. */
  paramResolver(translate?: TranslateParams): ParamResolver {
    return (v, slot) => {
      if (v instanceof I18nText) return this.t(v.text, v.params);
      if (v instanceof I18nNumber) return this.formatNumber(v.value, v.options);
      if (typeof v === 'string') return wantsTranslation(translate, slot) ? this.t(v) : v;
      if (typeof v === 'number' || typeof v === 'boolean') return String(v);
      return undefined;
    };
  }

  private initial(): Locale {
    const stored = safeGet(STORAGE_KEY);
    if (stored === 'de' || stored === 'en') return stored;
    return detectLocale(
      typeof navigator === 'undefined' ? undefined : (navigator.languages ?? [navigator.language]),
    );
  }
}
