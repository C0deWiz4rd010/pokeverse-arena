import { DE } from '../../../core/i18n/de.bundle';
import { MISFITS, fits, motherOf, type Fit, type Mate } from './compat';
import { DATA, animal } from './hatchery.testing';

const ok = (...groups: string[]): Fit => ({ ok: true, groups });
const no = (why: Extract<Fit, { ok: false }>['why']): Fit => ({ ok: false, why });

describe('who fits', () => {
  it.each<[string, Mate, Mate, Fit]>([
    ['one shared group', animal('charmander', 'f'), animal('dratini', 'm'), ok('dragon')],
    ['another group', animal('pikachu', 'f'), animal('togetic', 'm'), ok('fairy')],
    ['two shared groups', animal('pikachu', 'f'), animal('pikachu', 'm'), ok('ground', 'fairy')],
    ['no shared group', animal('eevee', 'f'), animal('togetic', 'm'), no('groups')],
    ['a group over two corners', animal('squirtle', 'f'), animal('meowth', 'm'), no('groups')],
    ['two Ditto', animal('ditto', 'n'), animal('ditto', 'n'), no('dittos')],
    ['a Ditto and a male', animal('ditto', 'n'), animal('pikachu', 'm'), ok()],
    ['a Ditto and one without a sex', animal('porygon', 'n'), animal('ditto', 'n'), ok()],
    ['no sex', animal('porygon', 'n'), animal('pikachu', 'f'), no('sexless')],
    ['no sex twice', animal('porygon', 'n'), animal('porygon', 'n'), no('sexless')],
    ['two females', animal('pikachu', 'f'), animal('eevee', 'f'), no('females')],
    ['two males', animal('pikachu', 'm'), animal('eevee', 'm'), no('males')],
    ['Nidoran', animal('nidoran-f', 'f'), animal('nidoran-m', 'm'), ok('monster', 'ground')],
    // The sex is the reason that is named first, although the groups differ too.
    ['two reasons', animal('eevee', 'f'), animal('togetic', 'f'), no('females')],
  ])('%s', (_, a, b, expected) => {
    expect(fits(a, b, DATA)).toEqual(expected);
    expect(fits(b, a, DATA).ok).toBe(expected.ok);
  });

  it('needs two different animals', () => {
    const pikachu = animal('pikachu', 'f');
    expect(fits(pikachu, null, DATA)).toEqual(no('incomplete'));
    expect(fits(null, pikachu, DATA)).toEqual(no('incomplete'));
    expect(fits(pikachu, pikachu, DATA)).toEqual(no('incomplete'));
    const ditto = animal('ditto', 'n');
    expect(fits(ditto, ditto, DATA)).toEqual(no('incomplete'));
  });

  it('lets relatives breed', () => {
    const mother = animal('pikachu', 'f');
    const son = animal('pikachu', 'm', [], { gen: 1, from: [25, 176] });
    expect(fits(mother, son, DATA).ok).toBe(true);
  });

  it('never pairs a line that the data do not know', () => {
    const gone = animal('pikachu', 'm', [], { dex: 151 });
    expect(fits(gone, animal('pikachu', 'f'), DATA)).toEqual(no('groups'));
    expect(fits(gone, animal('ditto', 'n'), DATA)).toEqual(no('groups'));
  });

  it('gives every reason a German sentence of its own', () => {
    const german = Object.values(MISFITS).map((text) => DE[text]);
    expect(german).not.toContain(undefined);
    expect(new Set(german).size).toBe(german.length);
  });
});

describe('the mother', () => {
  it('is the female, or who is with the Ditto', () => {
    const female = animal('charmander', 'f');
    const male = animal('dratini', 'm');
    const ditto = animal('ditto', 'n');
    const porygon = animal('porygon', 'n');
    expect(motherOf(female, male)).toBe(female);
    expect(motherOf(male, female)).toBe(female);
    expect(motherOf(ditto, male)).toBe(male);
    expect(motherOf(male, ditto)).toBe(male);
    expect(motherOf(porygon, ditto)).toBe(porygon);
  });
});
