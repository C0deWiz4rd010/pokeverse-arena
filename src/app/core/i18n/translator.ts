/**
 * The German lookup engine (exact keys, sentence patterns, "Speaker: line" splitting).
 * Loaded lazily together with the dictionary, so English visitors never download it.
 */

import { typedName } from './i18n-params';

export interface GermanBundle {
  readonly DE: Readonly<Record<string, string>>;
  readonly DE_PATTERNS: readonly (readonly [string, string])[];
}

interface CompiledPattern {
  readonly re: RegExp;
  readonly de: string;
  /** Slot names in English order ('' for anonymous `{}`), used to resolve `{name}` in the German text. */
  readonly names: readonly string[];
  /** Number of literal characters — more specific sentences are tried first. */
  readonly weight: number;
}

const SLOT = /\{(\w*)\}/g;
const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/g;
/** A capture that is only digits / punctuation needs no translation. */
const NO_LETTERS = /^[\d\s.,%×+\-–/:]*$/;
/** Recursion limit for captured pieces inside patterns. */
const MAX_DEPTH = 2;

function compilePattern(en: string, de: string): CompiledPattern {
  const names: string[] = [];
  let weight = 0;
  let source = '';
  let last = 0;
  for (const m of en.matchAll(SLOT)) {
    const literal = en.slice(last, m.index);
    weight += literal.length;
    source += literal.replace(REGEX_SPECIALS, '\\$&') + '(.+?)';
    names.push(m[1] ?? '');
    last = (m.index ?? 0) + m[0].length;
  }
  const tail = en.slice(last);
  weight += tail.length;
  source += tail.replace(REGEX_SPECIALS, '\\$&');
  return { re: new RegExp('^' + source + '$', 's'), de, names, weight };
}

export class Translator {
  private patterns: CompiledPattern[] | null = null;
  /** Fully evaluated (depth-0) translations only — see {@link run}. */
  private readonly memo = new Map<string, string>();

  /** English display name → German name of every Pokémon (arrives after the dictionary). */
  private names: ReadonlyMap<string, string> | null = null;
  private moves: ReadonlyMap<string, string> | null = null;

  constructor(private readonly dict: GermanBundle) {}

  /**
   * Teach the translator the names of Pokémon and moves ("Go, Charizard!"). Moves only count
   * inside a sentence: on its own, "Round" or "Return" is an ordinary word.
   */
  setNames(names: ReadonlyMap<string, string>, moves: ReadonlyMap<string, string>): void {
    this.names = names;
    this.moves = moves;
    this.memo.clear();
  }

  /** Exact dictionary hit, else a sentence pattern (`{}` slots), else the English text. */
  translate(text: string): string {
    return this.run(text, 0);
  }

  /**
   * Only depth-0 results are memoised: deeper calls stop recursing at {@link MAX_DEPTH}, so their
   * result can be less translated than a top-level call for the same text (core-13). A memoised
   * top-level result is complete and therefore also safe to reuse for nested captures.
   */
  private run(text: string, depth: number): string {
    const exact = this.dict.DE[text];
    if (exact !== undefined) return exact;
    const name = this.names?.get(text) ?? (depth > 0 ? this.moves?.get(text) : undefined);
    if (name !== undefined) return name;
    const cached = this.memo.get(text);
    if (cached !== undefined) return cached;

    let result = text;
    if (depth < MAX_DEPTH && /[A-Za-z]{2}/.test(text)) {
      const trimmed = text.trim();
      const known = trimmed !== text ? this.dict.DE[trimmed] : undefined;
      if (known !== undefined) {
        result = text.replace(trimmed, known);
      } else {
        for (const p of this.compiled()) {
          const m = p.re.exec(text);
          if (!m) continue;
          let next = 0;
          result = p.de.replace(SLOT, (_whole, name: string) => {
            const idx =
              name === '' ? next++ : /^\d+$/.test(name) ? Number(name) - 1 : p.names.indexOf(name);
            const cap = m[idx + 1];
            if (cap === undefined) return '';
            const typed = typedName(cap);
            if (typed !== null) return typed;
            // `{move}` is always a move, even where its name is a common word ("Rest").
            const move = name === 'move' ? this.moves?.get(cap) : undefined;
            if (move !== undefined) return move;
            return NO_LETTERS.test(cap) ? cap : this.run(cap, depth + 1);
          });
          break;
        }
        // "Speaker: line" — translate each side on its own.
        if (result === text) {
          const sep = text.indexOf(': ');
          if (sep > 0 && sep < 40) {
            const head = this.run(text.slice(0, sep), depth + 1);
            const tail = this.run(text.slice(sep + 2), depth + 1);
            if (head !== text.slice(0, sep) || tail !== text.slice(sep + 2))
              result = head + ': ' + tail;
          }
        }
      }
    }
    if (depth === 0) {
      if (this.memo.size > 4000) this.memo.clear();
      this.memo.set(text, result);
    }
    return result;
  }

  private compiled(): CompiledPattern[] {
    return (this.patterns ??= this.dict.DE_PATTERNS.map(([en, de]) => compilePattern(en, de)).sort(
      (a, b) => b.weight - a.weight,
    ));
  }
}
