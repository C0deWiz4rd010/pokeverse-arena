import type { Trait } from '../../../core/api/trait-index';

/** Slug endings that only name the default form. */
const DEFAULT_FORM =
  /-(normal|plant|altered|land|red-striped|standard|male|incarnate|ordinary|aria|shield|average|50|baile|midday|solo|red-meteor|disguised|amped|ice|full-belly|single-strike|family-of-four|green-plumage|zero|curly|two-segment)$/;
/** "Mr. Rime" ends like a form suffix but is a name. */
const KEEPS_SUFFIX: ReadonlySet<string> = new Set(['mr-mime', 'mr-rime']);
const HYPHENATED: ReadonlySet<string> = new Set([
  'ho-oh',
  'porygon-z',
  'jangmo-o',
  'hakamo-o',
  'kommo-o',
  'wo-chien',
  'chien-pao',
  'ting-lu',
  'chi-yu',
]);
const SPECIAL: Readonly<Record<string, string>> = {
  'nidoran-f': 'Nidoran',
  'nidoran-m': 'Nidoran',
  'mr-mime': 'Mr. Mime',
  'mr-rime': 'Mr. Rime',
  'mime-jr': 'Mime Jr.',
  'type-null': 'Type: Null',
  farfetchd: 'Farfetch’d',
  sirfetchd: 'Sirfetch’d',
  flabebe: 'Flabébé',
};

/** The English species name as the games write it: "mr-mime" → "Mr. Mime". */
export function englishName(slug: string): string {
  const base = KEEPS_SUFFIX.has(slug) ? slug : slug.replace(DEFAULT_FORM, '');
  return (
    SPECIAL[base] ??
    base
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(HYPHENATED.has(base) ? '-' : ' ')
  );
}

/**
 * Lower case without accents, with a plain apostrophe. Keeps the length of the text, so positions
 * found in the folded text cut the original.
 */
export function fold(text: string): string {
  return Array.from(text, (c) => {
    if (c === '’') return "'";
    return c.length > 1 ? c : c.normalize('NFD').charAt(0).toLowerCase();
  }).join('');
}

const families = new WeakMap<readonly Trait[], Map<number, Trait[]>>();

/** Every species of the evolution family of `id`, itself included, in Dex order. */
export function familyOf(traits: readonly Trait[], id: number): readonly Trait[] {
  let byChain = families.get(traits);
  if (!byChain) {
    byChain = new Map();
    for (const mon of traits) {
      const own = byChain.get(mon.chain);
      if (own) own.push(mon);
      else byChain.set(mon.chain, [mon]);
    }
    families.set(traits, byChain);
  }
  const mon = traits[id - 1];
  return mon ? (byChain.get(mon.chain) ?? []) : [];
}
