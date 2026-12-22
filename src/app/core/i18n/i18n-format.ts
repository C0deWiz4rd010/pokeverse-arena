import { Injectable, inject } from '@angular/core';
import { I18nService, type I18nParams, type TranslateParams } from './i18n.service';
import { PLACEHOLDER, paramValue } from './i18n-params';

/** One piece of a translated sentence: literal text, or the value of the `{slot}` it came from. */
export interface I18nPart {
  readonly text: string;
  /** Slot name (`'0'`, `'name'`) for inserted values, `null` for the sentence's own words. */
  readonly slot: string | null;
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Locale-aware formatting beyond plain numbers, and rich-text sentence parts. A separate service
 * (not part of `I18nService`) so the app shell's initial bundle does not carry it: inject it in
 * the lazy feature that needs it, or use the pipes (`pvPercent`, `pvDate`, `tParts`).
 * All methods read the locale signal, so computeds and templates update on a switch.
 */
@Injectable({ providedIn: 'root' })
export class I18nFormat {
  private readonly i18n = inject(I18nService);

  /** `1234.5` → „1,234.5“ / „1.234,5“ (same as `I18nService.formatNumber`). */
  number(value: number, options?: Intl.NumberFormatOptions): string {
    return this.i18n.formatNumber(value, options);
  }

  /** A fraction as percent: `0.255` → „26%“ / „26 %“ (0 fraction digits unless `options` say so). */
  percent(fraction: number, options?: Intl.NumberFormatOptions): string {
    const o: Intl.NumberFormatOptions = { style: 'percent', maximumFractionDigits: 0, ...options };
    return this.i18n.intl('number', o, (l) => new Intl.NumberFormat(l, o)).format(fraction);
  }

  /**
   * A date (`Date`, epoch ms or ISO string) for the active locale; default `dateStyle: 'medium'`
   * („4 Dec 2026“ / „04.12.2026“). A date-only `'YYYY-MM-DD'` key is a calendar day and is
   * shown as that day everywhere (formatted in UTC unless `options.timeZone` says otherwise).
   * Invalid input gives `''`.
   */
  date(
    value: Date | number | string,
    options: Intl.DateTimeFormatOptions = { dateStyle: 'medium' },
  ): string {
    let date: Date;
    let o = options;
    if (typeof value === 'string' && DATE_ONLY.test(value)) {
      date = new Date(value + 'T00:00:00Z');
      o = { timeZone: 'UTC', ...options };
    } else {
      date = value instanceof Date ? value : new Date(value);
    }
    if (Number.isNaN(date.getTime())) return '';
    return this.i18n.intl('date', o, (l) => new Intl.DateTimeFormat(l, o)).format(date);
  }

  /** `-1, 'day'` → „yesterday“ / „gestern“ (`numeric: 'auto'` by default). */
  relative(
    value: number,
    unit: Intl.RelativeTimeFormatUnit,
    options?: Intl.RelativeTimeFormatOptions,
  ): string {
    const o: Intl.RelativeTimeFormatOptions = { numeric: 'auto', ...options };
    return this.i18n
      .intl('relative', o, (l) => new Intl.RelativeTimeFormat(l, o))
      .format(value, unit);
  }

  /** `['Feuer', 'Wasser', 'Pflanze']` → „Feuer, Wasser und Pflanze“ (translate the items first). */
  list(items: readonly string[], options?: Intl.ListFormatOptions): string {
    return this.i18n.intl('list', options, (l) => new Intl.ListFormat(l, options)).format(items);
  }

  /**
   * The translated sentence split at its slots, for rich text (`<strong>` around values)
   * without fragment keys: one key per whole sentence, the template wraps the `slot` parts.
   * Slot values are resolved exactly like `t()` does (markers, `translate`).
   */
  parts(text: string, params?: I18nParams, translate?: TranslateParams): I18nPart[] {
    const template = this.i18n.template(text);
    const resolve = this.i18n.paramResolver(translate);
    const out: I18nPart[] = [];
    let last = 0;
    for (const m of template.matchAll(PLACEHOLDER)) {
      const at = m.index ?? 0;
      const key = m[1] ?? '';
      const value = params ? resolve(paramValue(params, key), key) : undefined;
      if (value === undefined) continue; // unknown slot: stays part of the literal text
      if (at > last) out.push({ text: template.slice(last, at), slot: null });
      out.push({ text: value, slot: key });
      last = at + m[0].length;
    }
    if (last < template.length) out.push({ text: template.slice(last), slot: null });
    return out;
  }
}
