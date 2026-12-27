import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAMILY, animal, dexOf, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import type { Animal, HatcheryState } from '../../game/modes/hatchery/types';
import { hurry, inRun, loaders, mountPage, save } from './page.testing';

const WISH = moveId('wish');
/** Hatched here: Pikachu's child with a Togetic, so Wish has been passed on over one line. */
const CHILD: Animal = {
  ...animal('pikachu', 'm', [], { id: 10, gen: 1, nature: 3, shiny: true }),
  moves: [{ id: WISH, links: 2 }],
  from: [dexOf('pikachu'), dexOf('togetic')],
};

describe('the sheet of an animal', () => {
  beforeEach(() => {
    localStorage.clear();
    hurry();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const sheetOf = async (id: number, state: HatcheryState) => {
    save(state);
    const page = await mountPage();
    await page.press('[data-resume]');
    await page.press('#tab-stable');
    await page.press(`pv-hatchery-stable [data-animal="${id}"]`);
    await page.press('[data-menu="details"]');
    return page;
  };

  it('shows sex, nature, the sentence, moves with their chain, and the parents', async () => {
    const orders = [order('eevee', ['wish'], { due: 9 })];
    const page = await sheetOf(10, inRun([...FAMILY, CHILD], orders));
    const facts = page.all('pv-hatchery-animal-sheet dd').map((one) => one.textContent.trim());
    expect(facts).toEqual(['Male', 'Adamant', 'Field, Fairy', 'Loves to eat']);
    expect(page.text('[data-values]')).toBe('Loves to eat');
    expect(page.text('pv-hatchery-animal-sheet')).toContain('It shines in another colour!');
    expect(page.text(`[data-chain="2"]`)).toBe('Chain: 2');
    expect(page.text('pv-hatchery-animal-sheet .move')).toContain('Wish wanted');
    // Child, and below it both parents.
    const tree = page.all('.tree > li > ul > li').map((one) => one.textContent.trim());
    expect(tree).toEqual(['Mother: Pikachu', 'Father: Togetic']);
  });

  it('shows the six values once the judge was asked, and then asks no more', async () => {
    const page = await sheetOf(10, inRun([...FAMILY, CHILD], [], { money: 100 }));
    await page.press('[data-menu="judge"]');
    expect(page.text('[data-values]')).toMatch(/^HP \d+ · Attack \d+ .* Speed \d+$/);
    expect(page.one('[data-menu="judge"]')).toBeNull();
    // The keyboard stays in the sheet although the button is gone.
    await vi.waitFor(() => expect(page.one('[role="dialog"]').contains(page.focus())).toBe(true));
  });

  it('calls nobody mother or father who had a child with Ditto', async () => {
    const child = { ...CHILD, moves: [], from: [dexOf('pikachu'), dexOf('ditto')] as const };
    const page = await sheetOf(10, inRun([...FAMILY, child], []));
    const tree = page.all('.tree > li > ul > li').map((one) => one.textContent.trim());
    expect(tree).toEqual(['Parent: Pikachu', 'Parent: Ditto']);
    expect(page.text('pv-hatchery-animal-sheet')).toContain('No special move');
  });

  it('says so when it has not hatched here', async () => {
    const page = await sheetOf(1, inRun(FAMILY, []));
    expect(page.one('.tree')).toBeNull();
    expect(page.text('pv-hatchery-animal-sheet')).toContain('nobody knows its parents');
  });

  it('asks which of two things the parent shall hold', async () => {
    const owned = { third: false, incubator: false, bracer: true };
    save(inRun(FAMILY, [], { places: [1, null, null], owned }));
    const page = await mountPage();
    await page.press('[data-resume]');
    await page.press('[data-item-of="1"]');
    await page.press('[data-stat="5"]');
    expect(page.state().items.bracer).toBe(1);
    expect(page.state().bracerStat).toBe(5);
    expect(page.one('[data-stat="5"]').getAttribute('aria-pressed')).toBe('true');
  });
});
