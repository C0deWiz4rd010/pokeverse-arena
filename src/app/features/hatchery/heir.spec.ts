/** Gifts and heir on the page: what is shown, who can be chosen, by which ways, and what is asked. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { FAMILY, animal, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import { EMPTY_HATCHERY_META, HATCHERY_META_KEY, heirOf } from '../../game/modes/hatchery/meta';
import type { HatcheryMeta, HatcheryState } from '../../game/modes/hatchery/types';
import { PAD } from '../poker/pad';
import { DPAD, plugIn } from './pad.testing';
import {
  hurry,
  inRun,
  loaders,
  mountPage,
  save,
  saveDaily,
  savedMeta,
  savedRun,
} from './page.testing';

const child = (id: number, name: string, sex: 'f' | 'm') => ({
  ...animal(name, sex, [], { id, gen: 1, nature: 3, from: [25, 175] }),
  moves: [{ id: moveId('wish'), links: 2 }],
});
const SON = child(10, 'pikachu', 'm');
const DAUGHTER = child(11, 'eevee', 'f');
const progress = (over: Partial<HatcheryMeta>) =>
  appStore.write(HATCHERY_META_KEY, { ...EMPTY_HATCHERY_META, ...over });

beforeEach(() => {
  localStorage.clear();
  hurry();
  TestBed.configureTestingModule({ providers: loaders().providers });
});
afterEach(() => {
  vi.useRealTimers();
  TestBed.resetTestingModule();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const words = () =>
  document.querySelector('pv-hatchery-gifts')!.textContent.replace(/\s+/g, ' ').trim();

describe('the reputation on the start page', () => {
  it('shows the first gift to somebody who has not played yet, and no empty family tree', async () => {
    const page = await mountPage();
    expect(words()).toContain('0 points Every run you finish adds its points.');
    expect(words()).toContain('Next gift, 1500 more points: You choose from 11 Pokémon.');
    expect(page.all('pv-hatchery-gifts li')).toHaveLength(0);
    expect(page.one('.tree-link')).toBeNull();
    expect(page.text('.play')).toContain('Choose six Pokémon');
  });

  it('shows what is open, what is next and the heir', async () => {
    progress({ points: 14_300, runs: 12, heir: heirOf(SON) });
    const page = await mountPage();
    expect(page.all('pv-hatchery-gifts li').map((one) => one.textContent.trim())).toEqual([
      'You start with 150 Taler.',
      'Seven Pokémon come along.',
      'You choose from 12 Pokémon.',
    ]);
    expect(words()).toContain(
      'Next gift, 7700 more points: The Power Bracer is there from the start.',
    );
    expect(page.text('pv-hatchery-gifts .heir')).toContain('Pikachu');
    expect(page.text('pv-hatchery-gifts .heir')).toContain('Wish');
    expect(page.text('.play')).toContain('Choose seven Pokémon');
    // The scored run is the same for everybody.
    expect(page.text('pv-hatchery-daily')).toContain('Six weeks with six Pokémon');
  });

  it('has nothing left to promise at the end', async () => {
    progress({ points: 22_000 });
    await mountPage();
    expect(words()).toContain('You have opened every gift!');
    expect(words()).not.toContain('Next gift');
  });
});

describe('choosing with gifts', () => {
  it('asks for seven everywhere and shows the heir, who takes no place', async () => {
    progress({ points: 8000, heir: heirOf(SON) });
    const page = await mountPage();
    await page.press('[data-new]');
    expect(page.live()).toBe('Who comes along? Choose 7. Pikachu ♂ comes along as your heir.');
    expect(page.text('#hatchery-pick')).toBe('Who comes along? Choose 7.');
    expect(page.text('pv-hatchery-pick .heir')).toContain('Your heir comes along as well:');
    expect(page.all('[data-offer]')).toHaveLength(11);
    await page.press('[data-go]');
    expect(page.live()).toBe('Choose 7 more');
    await page.press('[data-suggest]');
    expect(page.text('.state')).toContain('7 of 7');
    await page.press('[data-offer][aria-pressed="false"]');
    expect(page.live()).toContain('You have 7 already');
    await vi.waitFor(() => expect(page.one('.sure')).not.toBeNull());
    await page.press('[data-go]');
    expect(page.state().phase).toBe('week');
    expect(page.state().stable).toHaveLength(8);
  });
});

describe('the heir on the closing day', () => {
  const closing = async (over: Partial<HatcheryState> = {}, orders = [order('pikachu')]) => {
    const state = inRun([...FAMILY, SON, DAUGHTER], orders, {
      week: 13,
      phase: 'closing',
      points: 700,
      ...over,
    });
    save(state);
    const page = await mountPage();
    await page.press('[data-resume]');
    const checked = () =>
      page.all('[data-heir][aria-checked="true"]').map(({ dataset }) => dataset['heir']);
    return { ...page, checked };
  };

  it('is one of those who hatched here, or nobody, and is saved at once', async () => {
    const page = await closing();
    expect(page.all('[data-heir]').map(({ dataset }) => dataset['heir'])).toEqual([
      '0',
      '10',
      '11',
    ]);
    expect(page.text('[data-heir="0"]')).toBe('No heir');
    expect(page.checked()).toEqual(['0']);
    expect(page.text('pv-hatchery-heir')).toContain('four fifths of its values');
    expect(page.text('.closing-words')).toContain('choose an heir if you like');
    await page.press('[data-heir="10"]');
    expect(page.checked()).toEqual(['10']);
    expect(savedRun()!.state.heir).toBe(10);
    expect(page.text('.closing-words')).toBe('Hand over what is ready, then finish your run.');
    // The same press again changes nothing: a radio button cannot be switched off.
    await page.press('[data-heir="10"]');
    expect(savedRun()!.state.heir).toBe(10);
    await page.press('[data-heir="0"]');
    expect(savedRun()!.state.heir).toBeNull();
    expect(page.checked()).toEqual(['0']);
  });

  it('can be chosen with the arrow keys, and the focus goes along', async () => {
    const page = await closing();
    page.one('[data-heir="0"]').focus();
    await page.type('ArrowDown');
    expect(page.checked()).toEqual(['10']);
    expect(page.focus().dataset['heir']).toBe('10');
    await page.type('End');
    expect(page.checked()).toEqual(['11']);
    await page.type('Home');
    expect([page.checked(), page.focus().dataset['heir']]).toEqual([['0'], '0']);
    // Only the chosen one is a stop of the Tab key.
    expect(page.all('[data-heir][tabindex="0"]')).toHaveLength(1);
  });

  // Every step used to choose, so whoever walked down to the end of the page had a new heir.
  it('is not chosen by walking past with the gamepad, only with A', async () => {
    const pad = plugIn();
    const page = await closing();
    const at = (heir: string) =>
      vi.waitFor(() => expect(page.focus().dataset['heir'], 'focus').toBe(heir));
    const push = async (button: number) => {
      await pad.push(button);
      await page.wait();
    };
    page.one('[data-heir="0"]').focus();
    await push(DPAD.down);
    await at('10');
    await push(DPAD.right);
    await at('11');
    await push(DPAD.down);
    expect(page.focus().classList).toContain('give-up');
    await push(DPAD.up);
    await at('11');
    await push(DPAD.left);
    await at('10');
    expect(page.checked()).toEqual(['0']);
    expect(savedRun()!.state.heir).toBeNull();
    await push(PAD.a);
    expect(page.checked()).toEqual(['10']);
    expect(savedRun()!.state.heir).toBe(10);
    await push(DPAD.up);
    await at('0');
    expect(page.checked()).toEqual(['10']);
    pad.remove();
  });

  it('shows of everybody all moves and what is known of the values', async () => {
    const many = {
      ...SON,
      ivs: [1, 2, 3, 4, 30, 5] as const,
      moves: ['wish', 'fake-tears', 'charm', 'sing'].map((slug) => ({
        id: moveId(slug),
        links: 1,
      })),
    };
    const twin = { ...many, id: 9, judged: true };
    const page = await closing({ stable: [...FAMILY, many, twin] });
    for (const id of [10, 9]) {
      const moves = page.all(`[data-heir="${id}"] .move`).map((one) => one.textContent.trim());
      expect(moves).toEqual(['Wish', 'Fake Tears', 'Charm', 'Sing']);
      expect(page.one(`[data-heir="${id}"] b`)).toBeNull();
    }
    expect(page.text('[data-heir="10"]')).toContain('Strong will');
    expect(page.text('[data-heir="9"]')).toContain('Sp. Def 30');
  });

  it('says that the old one stays when nobody new is chosen', async () => {
    progress({ heir: heirOf(DAUGHTER) });
    const page = await closing();
    expect(page.text('[data-heir="0"]')).toBe('Keep Eevee ♀ as heir');
    await page.press('[data-week]');
    page.one('[role="alertdialog"] .confirm').click();
    await page.wait();
    expect(page.text('pv-hatchery-end')).toContain(
      'Your heir Eevee ♀ comes along again to your next free run.',
    );
    expect(savedMeta()!.lineage).toEqual([]);
  });

  it('is told on the result, with the family tree and the new gift', async () => {
    progress({ points: 900 });
    const page = await closing({ heir: 11 }, []);
    await page.press('[data-week]');
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('Eevee ♀ is your heir now and comes along to your next free run.');
    expect(text).toContain('A new gift for your free runs: You choose from 11 Pokémon.');
    expect(page.live()).toContain('A new gift for your free runs: You choose from 11 Pokémon.');
    expect(page.text('pv-hatchery-end .tree-link')).toBe('Family tree 1 heir');
  });

  it('is free again when the chosen one is delivered, and the focus goes there', async () => {
    const page = await closing({ heir: 10 });
    await page.press('[data-deliver="1"]');
    expect(page.text('.said')).toBe(
      'Pikachu ♂ is not your heir any more. You get 100 points and 100 Taler.',
    );
    expect(page.checked()).toEqual(['0']);
    expect(page.focus().id).toBe('hatchery-heir');
    await page.press('[data-tip]');
    expect(page.text('.said')).toBe('Tip: choose an heir if you like. Then finish the run!');
    await page.press('[data-heir="11"]');
    await page.press('[data-tip]');
    expect(page.text('.said')).toBe('Tip: everything is done. Finish the run!');
  });

  it('is named in the question before the run is given up', async () => {
    const page = await closing({ heir: 10 });
    await page.press('.give-up');
    expect(page.question()).toContain("Pikachu ♂ won't be your heir");
    page.one('[role="alertdialog"] .confirm').click();
    await page.wait();
    expect(savedMeta()).toMatchObject({ heir: null, lineage: [] });
    expect(page.text('pv-hatchery-end')).not.toContain('heir');
  });

  it('is named in the question before a new run takes the place of this one', async () => {
    save(inRun([...FAMILY, SON], [], { week: 13, phase: 'closing', points: 700, heir: 10 }));
    const page = await mountPage();
    await page.press('[data-new]');
    expect(page.text('[role="dialog"] p')).toBe(
      'Your open run is on its closing day. It ends then. ' +
        "Its points won't count for your reputation. Pikachu ♂ won't be your heir. " +
        'If you finish it first, you keep everything.',
    );
  });

  it('is not asked for when nobody has hatched', async () => {
    const page = await closing({ stable: FAMILY });
    expect(page.one('pv-hatchery-heir .heirs')).toBeNull();
    expect(page.text('.closing-words')).toBe('Hand over what is ready, then finish your run.');
  });

  it('is neither asked for nor promised in the daily run', async () => {
    progress({ heir: heirOf(DAUGHTER) });
    const today = '2027-01-15';
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T12:00:00Z`) });
    const state = inRun([...FAMILY, SON], [], { weeks: 6, week: 7, phase: 'closing', points: 420 });
    saveDaily(today, state);
    const page = await mountPage();
    await page.press('[data-daily], [data-resume]');
    expect(page.text('.closing-words')).toBe('Hand over what is ready, then finish your run.');
    expect(page.one('[data-heir]')).toBeNull();
    await page.press('[data-week]');
    expect(page.text('pv-hatchery-end')).not.toContain('heir');
  });
});
