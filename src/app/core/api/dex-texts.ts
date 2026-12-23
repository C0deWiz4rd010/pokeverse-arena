import { InjectionToken } from '@angular/core';
import { NATIONAL_DEX_MAX } from '../utils/dex';

export type DexTextLang = 'en' | 'de';

/** One entry per species (index `id - 1`), "" where PokéAPI has none. */
export interface DexTexts {
  /** "Seed Pokémon" */
  readonly genus: string[];
  /** One Pokédex text. It may name the species: hide that before showing it in a puzzle. */
  readonly flavor: string[];
}

const TIMEOUT_MS = 8000;

/** Where a language's file lives (built by tools/gen-dex-texts.mjs). */
export const dexTextPath = (kind: keyof DexTexts, lang: DexTextLang): string =>
  `data/${kind}-${lang}.json`;

/** Validate one file; throws on anything unexpected or incomplete. */
export function parseDexText(data: unknown): string[] {
  const { v, text } = (data ?? {}) as Record<string, unknown>;
  if (
    v !== 1 ||
    !Array.isArray(text) ||
    text.length < NATIONAL_DEX_MAX ||
    !text.every((entry) => typeof entry === 'string')
  ) {
    throw new Error('dex texts: unexpected format');
  }
  return text;
}

async function fetchText(kind: keyof DexTexts, lang: DexTextLang): Promise<string[]> {
  const base = typeof document !== 'undefined' ? document.baseURI : '/';
  const res = await fetch(new URL(dexTextPath(kind, lang), base), {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`dex texts: HTTP ${res.status}`);
  return parseDexText(await res.json());
}

/** Fetch both files of one language (the service worker keeps them from then on). */
export async function fetchDexTexts(lang: DexTextLang): Promise<DexTexts> {
  const [genus, flavor] = await Promise.all([fetchText('genus', lang), fetchText('flavor', lang)]);
  return { genus, flavor };
}

/** Loads the genus and Pokédex texts of a language (swap it in specs). */
export const DEX_TEXTS_LOADER = new InjectionToken<(lang: DexTextLang) => Promise<DexTexts>>(
  'DEX_TEXTS_LOADER',
  { providedIn: 'root', factory: () => fetchDexTexts },
);
