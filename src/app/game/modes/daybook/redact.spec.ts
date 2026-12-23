import genusDe from '../../../../../public/data/genus-de.json';
import genusEn from '../../../../../public/data/genus-en.json';
import flavorDe from '../../../../../public/data/flavor-de.json';
import flavorEn from '../../../../../public/data/flavor-en.json';
import namesDe from '../../../../../public/data/species-names-de.json';
import traitFile from '../../../../../public/data/traits.json';
import type { DexTextLang } from '../../../core/api/dex-texts';
import { parseTraits } from '../../../core/api/trait-index';
import { englishName, familyOf, fold } from './names';
import { createRedactor } from './redact';
import { NOT_DRAWABLE } from './seed';
import type { Redaction } from './types';

const traits = parseTraits(traitFile);
const germanNames: string[] = namesDe.de;
const flavor: Record<DexTextLang, string[]> = { en: flavorEn.text, de: flavorDe.text };
const genus: Record<DexTextLang, string[]> = { en: genusEn.text, de: genusDe.text };
const redactors = {
  en: createRedactor({ traits, germanNames, flavor: flavor.en, lang: 'en' }),
  de: createRedactor({ traits, germanNames, flavor: flavor.de, lang: 'de' }),
};

const open = ({ segments }: Redaction) => segments.map((s) => (s.masked ? '#' : s.text)).join('');
const hidden = ({ segments }: Redaction) => segments.filter((s) => s.masked).map((s) => s.text);
const flat = (text: string) =>
  fold(text)
    .replace(/[\s\-.:']+/g, ' ')
    .trim();

describe('englishName', () => {
  it('writes names as the games do', () => {
    expect(
      ['mr-mime', 'mr-rime', 'ho-oh', 'iron-valiant', 'giratina-altered', 'farfetchd'].map(
        englishName,
      ),
    ).toEqual(['Mr. Mime', 'Mr. Rime', 'Ho-Oh', 'Iron Valiant', 'Giratina', 'Farfetch’d']);
  });

  it('folds accents and keeps the length', () => {
    expect(fold('Flabébé’s Blättern')).toBe("flabebe's blattern");
  });
});

describe('redact on all species', () => {
  it.each(['en', 'de'] as const)(
    'leaves no family name in either language and enough text (%s)',
    (lang) => {
      const leaks: string[] = [];
      const short: number[] = [];
      for (const { id } of traits) {
        const text = flavor[lang][id - 1]!;
        const redaction = redactors[lang].redact(text, id);
        expect(redaction.segments.map((s) => s.text).join('')).toBe(text);
        if (redaction.readable < 40 && !NOT_DRAWABLE.has(id)) short.push(id);
        const left = flat(open(redaction));
        for (const mon of familyOf(traits, id)) {
          for (const name of [englishName(mon.name), germanNames[mon.id - 1]!]) {
            const key = flat(name).replace(/[♀♂]/g, '');
            const found =
              key.length >= 5
                ? left.includes(key)
                : new RegExp(`(^|[^a-z])${key}([^a-z]|$)`).test(left);
            if (found) leaks.push(`${id} ${key}`);
          }
        }
      }
      expect(leaks).toEqual([]);
      expect(short).toEqual([]);
    },
  );

  it('drops the genus hint only where the genus names the family', () => {
    for (const lang of ['en', 'de'] as const) {
      const named = traits
        .filter(({ id }) => redactors[lang].genusNamesFamily(genus[lang][id - 1]!, id))
        .map(({ id }) => id);
      expect(named).toEqual([96, 97, 439]);
    }
  });
});

describe('redact rules', () => {
  it('hides Mime inside pantomime', () => {
    for (const lang of ['en', 'de'] as const) {
      const out = open(redactors[lang].redact(flavor[lang][121]!, 122));
      expect(fold(out)).not.toContain('mime');
    }
  });

  it('takes the gender sign along', () => {
    expect(open(redactors.en.redact('A Nidoran♀ hides.', 29))).toBe('A # hides.');
  });

  it('keeps the prefix before a hyphen', () => {
    expect(open(redactors.de.redact('Als Mega-Glurak fliegt es.', 6))).toBe(
      'Als Mega-# fliegt es.',
    );
  });

  it('does not take "splitting" for Ting-Lu', () => {
    expect(hidden(redactors.en.redact('The ground is splitting.', 1003))).toEqual([]);
  });

  it('leaves ordinary German words that sound like a name', () => {
    for (const [id, text] of [
      [197, 'Des Nachts leuchtet es in der Nacht.'],
      [522, 'Ein Blitz, viele Blitze.'],
      [153, 'Es lebt zwischen Blättern.'],
    ] as const) {
      expect(hidden(redactors.de.redact(text, id))).toEqual([]);
    }
  });
});
