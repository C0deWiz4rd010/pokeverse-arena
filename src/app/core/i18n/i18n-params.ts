/**
 * Framework-free building blocks of the i18n API: parameter markers and interpolation.
 * Pure TypeScript, so game logic (`src/app/game/**`) can describe translatable messages
 * without depending on Angular or on `I18nService`.
 */

/** Values for `{0}`, `{1}` … (array) or `{name}` (record) slots. */
export type I18nParams = readonly unknown[] | Readonly<Record<string, unknown>>;

/**
 * Which plain-string parameters `t()` should translate as well: `true` for all of them,
 * or the slot indexes / names (`[1]`, `['next']`). Markers made with {@link tr} are always translated.
 */
export type TranslateParams = boolean | readonly (number | string)[];

/** A parameter (or a whole message) that is itself English source text — translated before it is inserted. */
export class I18nText {
  constructor(
    readonly text: string,
    readonly params?: I18nParams,
  ) {}
}

/** Invisible separator around a name the player typed (see {@link asName}). */
const NAME_MARK = '\u2063';

/**
 * Marks a player's or nickname inside an English sentence built by hand: the sentence patterns
 * leave it as typed ("Red" stays "Red", not "Rot"). Slots filled through `t()` need no mark.
 */
export const asName = (name: string): string => NAME_MARK + name + NAME_MARK;

/** The name inside an {@link asName} mark; null for any other text. */
export function typedName(text: string): string | null {
  return text.length > 1 && text.startsWith(NAME_MARK) && text.endsWith(NAME_MARK)
    ? text.slice(1, -1)
    : null;
}

/** A number that is inserted formatted for the active locale (`1.234,5` in German). */
export class I18nNumber {
  constructor(
    readonly value: number,
    readonly options?: Intl.NumberFormatOptions,
  ) {}
}

/**
 * Marks a parameter as translatable: `i18n.t('{0} Trainer', [tr(rank)])` → „Legende-Trainer“.
 * With params it describes a nested message: `tr('Lv{0}', [5])`. Safe to build in game code.
 */
export function tr(text: string, params?: I18nParams): I18nText {
  return new I18nText(text, params);
}

/** Marks a number parameter for locale formatting: `i18n.t('{0} ₽', [trNum(12500)])` → „12.500 ₽“. */
export function trNum(value: number, options?: Intl.NumberFormatOptions): I18nNumber {
  return new I18nNumber(value, options);
}

/** Turns one slot value into text; `undefined` leaves the `{slot}` untouched. */
export type ParamResolver = (value: unknown, slot: string) => string | undefined;

const enNumber = new Map<string, Intl.NumberFormat>();

/** Locale-free fallback used by {@link interpolate} without a resolver (English, no translation). */
export const plainResolver: ParamResolver = (v) => {
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (v instanceof I18nText) return interpolate(v.text, v.params);
  if (v instanceof I18nNumber) {
    const key = JSON.stringify(v.options ?? {});
    let f = enNumber.get(key);
    if (!f) enNumber.set(key, (f = new Intl.NumberFormat('en-GB', v.options)));
    return f.format(v.value);
  }
  return undefined;
};

/** The value of slot `key` (`'0'` or `'name'`) in `params`. */
export function paramValue(params: I18nParams, key: string): unknown {
  return Array.isArray(params)
    ? (params as readonly unknown[])[Number(key)]
    : (params as Readonly<Record<string, unknown>>)[key];
}

/** Matches `{0}` / `{name}` slots in a translated template. */
export const PLACEHOLDER = /\{(\w+)\}/g;

/** Replace `{0}`, `{1}` / `{name}` placeholders with the given values (unknown slots stay as they are). */
export function interpolate(
  template: string,
  params?: I18nParams,
  resolve: ParamResolver = plainResolver,
): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER, (whole: string, key: string) => {
    return resolve(paramValue(params, key), key) ?? whole;
  });
}
