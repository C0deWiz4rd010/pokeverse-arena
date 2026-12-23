/** Loader stubs with the shipped data, for specs of the Daybook page. */
import { vi } from 'vitest';
import flavorDe from '../../../../public/data/flavor-de.json';
import flavorEn from '../../../../public/data/flavor-en.json';
import genusDe from '../../../../public/data/genus-de.json';
import genusEn from '../../../../public/data/genus-en.json';
import namesDe from '../../../../public/data/species-names-de.json';
import { DEX_TEXTS_LOADER, type DexTextLang } from '../../core/api/dex-texts';
import { SPECIES_NAMES_DE_LOADER } from '../../core/api/species-names';
import { TRAIT_INDEX_LOADER } from '../../core/api/trait-index';
import { TRAITS } from '../../game/modes/daybook/page.testing';

export function loaders() {
  const traits = vi.fn(() => Promise.resolve(TRAITS));
  const texts = vi.fn((lang: DexTextLang) =>
    Promise.resolve(
      lang === 'de'
        ? { genus: genusDe.text, flavor: flavorDe.text }
        : { genus: genusEn.text, flavor: flavorEn.text },
    ),
  );
  return {
    traits,
    texts,
    providers: [
      { provide: TRAIT_INDEX_LOADER, useValue: traits },
      { provide: DEX_TEXTS_LOADER, useValue: texts },
      { provide: SPECIES_NAMES_DE_LOADER, useValue: () => Promise.resolve(namesDe) },
    ],
  };
}
