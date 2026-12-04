/**
 * Shape guards for values read back from storage or a backup file. A guard turns an
 * untrusted `unknown` into a typed value, or returns `undefined` when the value is
 * unusable — the store then keeps a `…:corrupt` copy and falls back to the default.
 *
 * List guards are lenient: they keep the valid items of an array instead of throwing the
 * whole list away because of one bad entry (a caught-list with one stray string is still
 * worth keeping).
 */
export type Guard<T> = (value: unknown) => T | undefined;

/** Hard cap for stored lists, so a crafted save cannot make the app iterate millions of items. */
export const MAX_STORED_LIST = 5000;

export const asBoolean: Guard<boolean> = (v) => (typeof v === 'boolean' ? v : undefined);

export const asFiniteNumber: Guard<number> = (v) =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** Integer ≥ 0. */
export const asCount: Guard<number> = (v) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined;

/** Integer ≥ 1 (dex numbers, ids). */
export const asPositiveInt: Guard<number> = (v) =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : undefined;

/** A string of at most `max` characters. */
export function asString(max = 200): Guard<string> {
  return (v) => (typeof v === 'string' && v.length <= max ? v : undefined);
}

export function asOneOf<T extends string>(values: readonly T[]): Guard<T> {
  return (v) =>
    typeof v === 'string' && (values as readonly string[]).includes(v) ? (v as T) : undefined;
}

export function asNullable<T>(guard: Guard<T>): Guard<T | null> {
  return (v) => (v === null ? null : guard(v));
}

/** Keeps the valid items of an array (capped at `max`); anything that is not an array fails. */
export function asArrayOf<T>(item: Guard<T>, max = MAX_STORED_LIST): Guard<T[]> {
  return (v) => {
    if (!Array.isArray(v)) return undefined;
    const out: T[] = [];
    for (const raw of v.slice(0, max)) {
      const ok = item(raw);
      if (ok !== undefined) out.push(ok);
    }
    return out;
  };
}

/** Distinct positive integers (dex numbers). */
export const asIdList: Guard<number[]> = (v) => {
  const list = asArrayOf(asPositiveInt)(v);
  return list ? [...new Set(list)] : undefined;
};

/** Distinct short strings (ids, slugs). */
export const asStringList: Guard<string[]> = (v) => {
  const list = asArrayOf(asString(120))(v);
  return list ? [...new Set(list)] : undefined;
};

export function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/**
 * Object guard that starts from `defaults` and takes every field whose guard accepts the
 * stored value — a record with one damaged field keeps the rest. Fails only when the value
 * is not an object at all.
 */
export function withDefaults<T extends object>(
  defaults: T,
  fields: { readonly [K in keyof T]?: Guard<T[K]> },
): Guard<T> {
  return (v) => {
    if (!isRecord(v)) return undefined;
    const out = { ...defaults } as Record<string, unknown>;
    for (const key of Object.keys(fields) as (keyof T & string)[]) {
      const guard = fields[key];
      if (!guard || !(key in v)) continue;
      const ok = guard(v[key]);
      if (ok !== undefined) out[key] = ok;
    }
    return out as T;
  };
}
