import type { DexTextLang } from '../../../core/api/dex-texts';
import type { Trait } from '../../../core/api/trait-index';
import { englishName, familyOf, fold } from './names';
import type { RedactSegment, Redaction } from './types';

const words = (list: string): ReadonlySet<string> => new Set(list.trim().split(/\s+/));

/** Parts of multi-word names that are ordinary words: never masked on their own. */
const PART_STOP = words(`
iron great tail walking brute flutter scream sandy shocks treads bundle hands moth thorns roaring
moon valiant wake leaves fire bolt raging boulder crown type null slither wing gouging`);

/** Ordinary words that look like a piece of a name (folded). Not used for full names. */
const ALLOW = words(`
duck ducks star stars stark starke starken starker electric electrical electricity elektrisch
elektrische elektrizitat magnetic magnetische magnet magneten magnetfeld apple apfel sonne
tentacles tentacle tentakel tentakeln tentakels meditate meditates meditation meditiert parasite
parasites parasitic parasitare parasit cotton peck matcha ninja ninjas erupt nose mane links watch
land lamp lord flames trees shadows kicks lick gulps floats tunes drill leaves leaf snow schnee
salt salz coal clay dust wool wolle sweet type great tusk slither wing iron valiant melts metals
horn claws claw rocks spirits nine gallops beak beaks slash licht lauch hefe pilz baum blatt
steine traum berge agiler langer sternen panzer isso tropen antlers ladies null bulls bull sire
sand sands sandy mime nacht nachts blitz blitze blattern`);

/** A word in at least this many texts of the language is ordinary. */
const COMMON = 25;

const ENDINGS: Readonly<Record<DexTextLang, readonly string[]>> = {
  en: ['', 's', 'es'],
  de: ['', 's', 'es', 'e', 'n', 'en', 'er', 'ern'],
};

/** Inflections a short name may carry as a whole word. */
const INFLECTION = "(?:'?s|es|n|en|')?";

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

interface FamilyKeys {
  /** One pattern per full name or name part. */
  readonly patterns: readonly RegExp[];
  readonly prefixes: readonly string[];
  readonly suffixes: readonly string[];
  /** Compact folded names of the family, both languages. */
  readonly names: readonly string[];
}

export interface RedactorSource {
  readonly traits: readonly Trait[];
  /** Index `id - 1`; needed in both UI languages. */
  readonly germanNames: readonly string[];
  /** The Pokédex texts of `lang`, index `id - 1`. */
  readonly flavor: readonly string[];
  readonly lang: DexTextLang;
}

export interface Redactor {
  /** Hide everything in `text` that gives away the family of `id`. */
  redact(text: string, id: number): Redaction;
  /** Whether the genus names the family: then it is no hint. */
  genusNamesFamily(genus: string, id: number): boolean;
}

export function createRedactor({ traits, germanNames, flavor, lang }: RedactorSource): Redactor {
  let frequency: Map<string, number> | undefined;
  const textsWith = (word: string): number => {
    if (!frequency) {
      frequency = new Map();
      for (const text of flavor) {
        for (const w of new Set(fold(text).match(/\p{L}+/gu) ?? [])) {
          frequency.set(w, (frequency.get(w) ?? 0) + 1);
        }
      }
    }
    return frequency.get(word) ?? 0;
  };

  const keysOf = (id: number): FamilyKeys => {
    const terms = new Set<string>();
    const perLang: string[][] = [[], []];
    for (const mon of familyOf(traits, id)) {
      [englishName(mon.name), germanNames[mon.id - 1] ?? ''].forEach((name, at) => {
        const bits = fold(name)
          .replace(/[♀♂]/g, '')
          .split(/[\s\-.:']+/)
          .filter(Boolean);
        if (!bits.length) return;
        terms.add(bits.join(' '));
        perLang[at]!.push(bits.join(''));
        if (bits.length > 1) {
          for (const bit of bits) if (bit.length >= 4 && !PART_STOP.has(bit)) terms.add(bit);
        }
      });
    }

    const prefixes = new Set<string>();
    const suffixes = new Set<string>();
    for (const names of perLang) {
      names.forEach((x, a) => {
        for (const y of names.slice(a + 1)) {
          if (x === y) continue;
          let p = 0;
          while (p < x.length && x[p] === y[p]) p++;
          let s = 0;
          while (s < x.length && s < y.length && x.at(-1 - s) === y.at(-1 - s)) s++;
          if (p >= 4) prefixes.add(x.slice(0, p));
          if (s >= 4) suffixes.add(x.slice(x.length - s));
        }
      });
    }

    // Long names are hidden inside other words too, short ones only as whole words.
    const patterns = [...terms].map((term) => {
      const bits = term.split(' ');
      const body = bits.map(escape).join("[\\s\\-.:']*");
      const whole = bits.join('').length <= 4 && term !== 'mime';
      return new RegExp(
        whole ? `(?<![\\p{L}\\p{N}])${body}${INFLECTION}(?![\\p{L}\\p{N}])` : body,
        'gu',
      );
    });
    return {
      patterns,
      prefixes: [...prefixes],
      suffixes: [...suffixes],
      names: perLang.flat(),
    };
  };

  /** A rare word that is a large piece of a family name ("gallops" for Gallopa). */
  const echoes = (word: string, names: readonly string[]): boolean => {
    if (textsWith(word) >= COMMON || PART_STOP.has(word)) return false;
    return ENDINGS[lang].some((ending) => {
      if (!word.endsWith(ending)) return false;
      const stem = word.slice(0, word.length - ending.length);
      return (
        stem.length >= 4 &&
        !PART_STOP.has(stem) &&
        names.some(
          (name) =>
            (name.startsWith(stem) || name.endsWith(stem)) && stem.length >= 0.6 * name.length,
        )
      );
    });
  };

  return {
    redact(text, id) {
      const folded = fold(text);
      const keys = keysOf(id);
      const spans: [number, number][] = [];
      const inWord = /[\p{L}\p{N}]/u;
      // Every hit grows to its whole word, a possessive and a gender sign.
      const add = (from: number, to: number) => {
        while (from > 0 && inWord.test(folded.charAt(from - 1))) from--;
        while (to < folded.length && inWord.test(folded.charAt(to))) to++;
        const possessive = /^'\p{L}{0,2}(?!\p{L})/u.exec(folded.slice(to));
        if (possessive) to += possessive[0].length;
        while (/[♀♂]/.test(text.charAt(to))) to++;
        spans.push([from, to]);
      };

      for (const pattern of keys.patterns) {
        for (const hit of folded.matchAll(pattern)) add(hit.index, hit.index + hit[0].length);
      }
      for (const hit of folded.matchAll(/\p{L}+/gu)) {
        const word = hit[0];
        if (word.length < 4 || ALLOW.has(word)) continue;
        if (
          keys.prefixes.some((stem) => word.startsWith(stem)) ||
          keys.suffixes.some((stem) => word.endsWith(stem)) ||
          echoes(word, keys.names)
        ) {
          add(hit.index, hit.index + word.length);
        }
      }

      spans.sort((a, b) => a[0] - b[0]);
      const merged: [number, number][] = [];
      for (const span of spans) {
        const last = merged.at(-1);
        if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
        else merged.push([...span]);
      }

      const segments: RedactSegment[] = [];
      let at = 0;
      let readable = 0;
      const open = (to: number) => {
        if (to <= at) return;
        const part = text.slice(at, to);
        readable += part.replace(/\s/g, '').length;
        segments.push({ text: part, masked: false });
      };
      for (const [from, to] of merged) {
        open(from);
        segments.push({ text: text.slice(from, to), masked: true });
        at = to;
      }
      open(text.length);
      return { segments, readable };
    },

    genusNamesFamily(genus, id) {
      const folded = fold(genus);
      return keysOf(id).patterns.some((pattern) => folded.search(pattern) >= 0);
    },
  };
}
