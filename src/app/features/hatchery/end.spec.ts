import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAMILY, animal, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import { BIG } from '../../game/modes/hatchery/order';
import type { HatcheryState, Order } from '../../game/modes/hatchery/types';
import { hurry, inRun, loaders, mountPage, save, savedMeta } from './page.testing';

const SON = {
  ...animal('pikachu', 'm', [], { id: 10, gen: 1 }),
  moves: [{ id: moveId('wish'), links: 2 }],
};

describe('the result of a run', () => {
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

  const closing = async (over: Partial<HatcheryState>) => {
    save(inRun([...FAMILY, SON], [], { week: 13, phase: 'closing', ...over }));
    const page = await mountPage();
    await page.press('[data-resume]');
    return page;
  };

  it('tells points, stars, reputation, the longest chain and what was handed over', async () => {
    const big: Order = { ...order('eevee', ['wish'], { no: 7 }), kind: BIG };
    const delivered = [
      { order: order('pikachu', [], { no: 2 }), animal: { ...SON, id: 11 }, points: 150 },
      {
        order: big,
        animal: { ...animal('eevee', 'f', ['wish'], { id: 12, gen: 2 }) },
        points: 800,
      },
    ];
    const page = await closing({ points: 950, money: 40, delivered, nextId: 20 });
    expect(page.text('.closing-words')).toContain('Hand over what is ready');
    await page.press('[data-week]');
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('950 points');
    expect(text).toContain('1 of 3 stars');
    expect(text).toContain('The next star comes at 1400 points.');
    expect(text).toContain('This is your best run!');
    expect(text).toContain('You have done the big order!');
    expect(text).toContain('Your reputation from all runs: 950 points.');
    expect(text).toContain('Longest chain in this run: 2');
    expect(text).toContain('40 Taler are left. They stay here and never become coins.');
    expect(page.all('.given li')).toHaveLength(2);
    expect(page.text('.given .big')).toContain('Eevee · Wish');
    // What comes with later steps is not promised.
    expect(text).not.toMatch(/heir|gift|daily/i);
    expect(page.live()).toBe('950 points. 1 of 3 stars.');
    expect(page.focus().id).toBe('hatchery-end');
    expect(savedMeta()).toMatchObject({ runs: 1, points: 950, big: 1, heir: null });
  });

  it('says that a run which was given up does not count', async () => {
    save(inRun([...FAMILY, SON], [], { week: 5, points: 300 }));
    const page = await mountPage();
    await page.press('[data-resume]');
    await page.press('#tab-orders');
    await page.press('.give-up');
    page.one('[role="alertdialog"] .confirm').click();
    await page.wait();
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('You gave this run up.');
    expect(text).toContain('The points of this run do not count for your reputation.');
    expect(text).toContain('Everybody who hatched here is in your collection.');
    expect(text).not.toMatch(/best run|reputation from|Taler/);
    expect(page.text('.given .none')).toContain('Nobody this time.');
    expect(savedMeta()).toMatchObject({ runs: 0, points: 0, best: 0, chain: 2 });
  });

  it('promises no reputation when the browser has not saved the run', async () => {
    const page = await closing({ points: 950 });
    const real = localStorage.setItem.bind(localStorage);
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key, value) => {
      if (key.endsWith('hatchery:meta')) throw new Error('quota');
      real(key, value);
    });
    await page.press('[data-week]');
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('950 points');
    expect(text).not.toMatch(/reputation|best run/);
    // It says so, for the eyes and for the ears; who hatched was saved before.
    expect(text).toContain("Your browser couldn't save everything from this run yet.");
    expect(page.live()).toContain("Your browser couldn't save everything from this run yet.");
    expect(text).toContain('Everybody who hatched here is in your collection.');
    // Room again, and the player comes back to the tab.
    full.mockRestore();
    document.dispatchEvent(new Event('visibilitychange'));
    await page.wait();
    expect(page.text('pv-hatchery-end')).not.toContain("couldn't save");
    expect(page.text('pv-hatchery-end')).toContain('Your reputation from all runs: 950 points.');
    expect(savedMeta()).toMatchObject({ runs: 1, points: 950 });
  });

  it('promises no collection when the browser has saved nothing at all', async () => {
    save(inRun([...FAMILY, SON], [], { week: 13, phase: 'closing', points: 950 }));
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    const page = await mountPage();
    await page.press('[data-resume]');
    await page.press('[data-week]');
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('950 points');
    expect(text).toContain("Your browser couldn't save everything from this run yet.");
    expect(text).not.toMatch(/collection|reputation|best run/);
  });

  it('knows the longest chain and the collection of somebody who was sold or has forgotten', async () => {
    const page = await closing({
      stable: FAMILY,
      born: { chain: 4, dex: [SON.dex], shiny: [] },
    });
    await page.press('[data-week]');
    const text = page.text('pv-hatchery-end');
    expect(text).toContain('Longest chain in this run: 4');
    expect(text).toContain('Everybody who hatched here is in your collection.');
  });

  it('speaks of the collection also when nobody has inherited a move, but not of nobody', async () => {
    const page = await closing({ stable: [...FAMILY, { ...SON, moves: [] }] });
    await page.press('[data-week]');
    expect(page.text('pv-hatchery-end')).toContain('Everybody who hatched here');
    expect(page.text('pv-hatchery-end')).not.toContain('Longest chain');
  });

  it('says nothing of a collection when nobody has hatched', async () => {
    const page = await closing({ stable: FAMILY });
    await page.press('[data-week]');
    expect(page.text('pv-hatchery-end')).not.toMatch(/collection|chain/);
  });
});
