import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService, type I18nParams, type Locale, type TranslateParams } from './i18n.service';
import { I18nFormat, type I18nPart } from './i18n-format';

/**
 * Shared memo for the impure i18n pipes: they re-run on every change detection (to follow the
 * locale signal) but only recompute when the locale or an argument reference changed.
 * Array/object literals in templates are memoised by Angular, so their reference is stable.
 */
abstract class LocaleMemoPipe<R> {
  protected readonly i18n = inject(I18nService);
  protected readonly format = inject(I18nFormat);
  private lastLocale: Locale | null = null;
  private lastRevision = -1;
  private lastArgs: readonly unknown[] = [];
  private lastResult!: R;

  protected memo(args: readonly unknown[], compute: () => R): R {
    const locale = this.i18n.locale();
    const revision = this.i18n.revision();
    if (
      locale === this.lastLocale &&
      revision === this.lastRevision &&
      args.length === this.lastArgs.length &&
      args.every((a, i) => Object.is(a, this.lastArgs[i]))
    ) {
      return this.lastResult;
    }
    this.lastLocale = locale;
    this.lastRevision = revision;
    this.lastArgs = args;
    return (this.lastResult = compute());
  }
}

/**
 * Plurals: `{{ total | tn: '{0} result' : '{0} results' }}` → „1 Ergebnis“ / „12 Ergebnisse“.
 * Optional params / translate flags as for `t`: `{{ n | tn: one : other : [chance, n] }}`.
 * Both English forms need their own dictionary entry.
 */
@Pipe({ name: 'tn', pure: false })
export class PluralPipe extends LocaleMemoPipe<string> implements PipeTransform {
  transform(
    count: number | null | undefined,
    one: string,
    other: string,
    params?: I18nParams,
    translate?: TranslateParams,
  ): string {
    if (count === null || count === undefined || Number.isNaN(count)) return '';
    return this.memo([count, one, other, params, translate], () =>
      this.i18n.plural(count, one, other, params, translate),
    );
  }
}

/**
 * A translated sentence split at its slots, for rich text without fragment keys:
 * `@for (p of 'Choose {0} Pokémon — selected {1}/{0}.' | tParts: [size, picked]; track $index) {
 *    @if (p.slot) { <strong>{{ p.text }}</strong> } @else { {{ p.text }} } }`
 */
@Pipe({ name: 'tParts', pure: false })
export class TranslatePartsPipe extends LocaleMemoPipe<I18nPart[]> implements PipeTransform {
  transform(
    text: string | null | undefined,
    params?: I18nParams,
    translate?: TranslateParams,
  ): I18nPart[] {
    if (!text) return [];
    return this.memo([text, params, translate], () => this.format.parts(text, params, translate));
  }
}

/** `{{ 1234.5 | pvNumber }}` → „1,234.5“ / „1.234,5“ · `{{ kg | pvNumber: { maximumFractionDigits: 1 } }}`. */
@Pipe({ name: 'pvNumber', pure: false })
export class LocaleNumberPipe extends LocaleMemoPipe<string> implements PipeTransform {
  transform(value: number | null | undefined, options?: Intl.NumberFormatOptions): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '';
    return this.memo([value, options], () => this.i18n.formatNumber(value, options));
  }
}

/** `{{ 0.25 | pvPercent }}` → „25%“ / „25 %“ (value is a fraction). */
@Pipe({ name: 'pvPercent', pure: false })
export class LocalePercentPipe extends LocaleMemoPipe<string> implements PipeTransform {
  transform(value: number | null | undefined, options?: Intl.NumberFormatOptions): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '';
    return this.memo([value, options], () => this.format.percent(value, options));
  }
}

/**
 * `{{ daily.today | pvDate }}` → „4 Dec 2026“ / „04.12.2026“ ·
 * `{{ at | pvDate: { dateStyle: 'short', timeStyle: 'short' } }}`. `'YYYY-MM-DD'` keys stay that calendar day.
 */
@Pipe({ name: 'pvDate', pure: false })
export class LocaleDatePipe extends LocaleMemoPipe<string> implements PipeTransform {
  transform(
    value: Date | number | string | null | undefined,
    options?: Intl.DateTimeFormatOptions,
  ): string {
    if (value === null || value === undefined || value === '') return '';
    return this.memo([value, options], () =>
      options ? this.format.date(value, options) : this.format.date(value),
    );
  }
}
