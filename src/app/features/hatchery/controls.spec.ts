import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsService } from '../../core/ui/keyboard';
import { FAMILY, animal, order } from '../../game/modes/hatchery/hatchery.testing';
import type { HatcheryState } from '../../game/modes/hatchery/types';
import { PAD } from '../poker/pad';
import { DPAD, RB, plugIn } from './pad.testing';
import { hurry, inRun, loaders, mountPage, save } from './page.testing';

const start = () => {
  localStorage.clear();
  hurry();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue();
  TestBed.configureTestingModule({ providers: loaders().providers });
};
const end = () => {
  TestBed.resetTestingModule();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
};
const inWeek = async (state: HatcheryState) => {
  save(state);
  const page = await mountPage();
  await page.press('[data-resume]');
  return page;
};

describe('Hatchery by keyboard', () => {
  beforeEach(start);
  afterEach(end);

  it('turns the tabs with 1, 2 and 3 and takes the focus along', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    for (const [key, tab] of [
      ['3', 'orders'],
      ['2', 'stable'],
      ['1', 'nest'],
    ] as const) {
      await page.type(key);
      expect(page.one(`#tab-${tab}`).getAttribute('aria-selected')).toBe('true');
      await vi.waitFor(() => expect(page.focus().id).toBe(`tab-${tab}`));
    }
  });

  it('asks for the tip with T, does it with a second one, and ends the week with N', async () => {
    const page = await inWeek(inRun(FAMILY, [order('eevee', ['wish'], { due: 9 })]));
    await page.type('t');
    expect(page.text('.said')).toMatch(/^Tip: put /);
    await page.type('T');
    expect(page.state().places.slice(0, 2).sort()).toEqual([1, 2]);
    await page.type('n');
    expect(page.state().week).toBe(2);
    expect(page.one('pv-hatchery-week-report')).not.toBeNull();
    // An open dialog keeps the keys of the page away.
    await page.type('n');
    await page.type('2');
    expect(page.state().week).toBe(2);
    expect(page.one('#tab-nest').getAttribute('aria-selected')).toBe('true');
    await page.type('Escape');
    expect(page.one('[role="dialog"]')).toBeNull();
    await vi.waitFor(() => expect(page.focus().id).toBe('hatchery-week'));
  });

  it('presses nothing while a key is held, or when the shortcuts are switched off', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    const hold = async (key: string) => {
      page
        .focus()
        .dispatchEvent(new KeyboardEvent('keydown', { key, repeat: true, bubbles: true }));
      await page.wait();
    };
    for (const key of ['3', 't', 'n']) await hold(key);
    expect([page.state().week, page.question(), page.one('.said')]).toEqual([1, '', null]);
    expect(page.one('#tab-nest').getAttribute('aria-selected')).toBe('true');
    expect(page.one('[data-week]').getAttribute('aria-keyshortcuts')).toBe('N');

    TestBed.inject(ShortcutsService).setEnabled(false);
    await page.wait();
    for (const key of ['3', 't', 'n']) await page.type(key);
    expect([page.state().week, page.question(), page.one('.said')]).toEqual([1, '', null]);
    expect(page.all('[aria-keyshortcuts], .run kbd')).toHaveLength(0);
  });

  it('suggests and begins with the same keys while the six are chosen', async () => {
    const page = await mountPage();
    await page.press('[data-new]');
    await page.type('t');
    await vi.waitFor(() => expect(page.one('.sure').dataset['sure']).toBe('certain'));
    await page.type('n');
    expect(page.state().phase).toBe('week');
  });

  it('gives the focus back to the animal when its sheet, opened from the menu, is closed', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await page.press('#tab-stable');
    await page.press('pv-hatchery-stable [data-animal="2"]');
    await page.press('[data-menu="details"]');
    await page.type('Escape');
    await vi.waitFor(() => expect(page.focus().dataset['animal']).toBe('2'));
  });
});

describe('Hatchery by gamepad', () => {
  let pad: ReturnType<typeof plugIn>;
  beforeEach(() => {
    start();
    pad = plugIn();
  });
  afterEach(() => {
    pad.remove();
    end();
  });

  const isOn = (page: Awaited<ReturnType<typeof mountPage>>, tab: string) =>
    vi.waitFor(() => expect(page.one(`#tab-${tab}`).getAttribute('aria-selected')).toBe('true'));

  it('turns one tab for each press of LB or RB, however long it is held', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await pad.hold(RB);
    await pad.seen();
    await pad.seen();
    await isOn(page, 'stable');
    await pad.hold(0);
    await pad.push(RB);
    await isOn(page, 'orders');
    await vi.waitFor(() => expect(page.focus().id).toBe('tab-orders'));
    // Round it goes, as with the arrow keys.
    await pad.push(RB);
    await isOn(page, 'nest');
    await pad.push(PAD.lb);
    await isOn(page, 'orders');
    // B leads back to the nest.
    await pad.push(PAD.b);
    await isOn(page, 'nest');
    expect(page.all('.tabs kbd').map((one) => one.textContent)).toEqual(['LB', 'RB']);
  });

  it('tells the tip with X and does it with a second X', async () => {
    const page = await inWeek(inRun(FAMILY, [order('eevee', ['wish'], { due: 9 })]));
    await pad.push(PAD.x);
    await page.wait();
    expect(page.text('.said')).toMatch(/^Tip: put /);
    await pad.push(PAD.x);
    await page.wait();
    expect(page.state().places.slice(0, 2).sort()).toEqual([1, 2]);
  });

  it('shows all about the animal under the focus with Y, and leaves with B', async () => {
    const page = await inWeek(inRun(FAMILY, [], { places: [3, null, null] }));
    // Nothing chosen yet: the press is answered.
    page.one('#hatchery-week').focus();
    await pad.push(PAD.y);
    await page.wait();
    expect(page.text('.said')).toBe('Choose a Pokémon in the stable or in the nest first.');

    page.one('[data-place="1"]').focus();
    await pad.push(PAD.y);
    await page.wait();
    expect(page.text('pv-hatchery-animal-sheet h2')).toContain('Eevee');
    await pad.push(PAD.b);
    await page.wait();
    expect(page.one('[role="dialog"]')).toBeNull();
    await vi.waitFor(() => expect(page.focus().dataset['place']).toBe('1'));

    // From the menu too.
    await page.press('#tab-stable');
    page.one('pv-hatchery-stable [data-animal="2"]').focus();
    await pad.push(PAD.a);
    await page.wait();
    expect(page.one('pv-hatchery-animal-menu')).not.toBeNull();
    await pad.push(PAD.y);
    await page.wait();
    expect(page.text('pv-hatchery-animal-sheet h2')).toContain('Togetic');
  });

  it('answers a question with B as no, and closes the report with it', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    page.one('[data-week]').focus();
    await pad.push(PAD.a);
    await vi.waitFor(() => expect(page.question()).toContain('End the week without a pair?'));
    await page.wait();
    await pad.push(PAD.b);
    await page.wait();
    expect([page.question(), page.state().week]).toEqual(['', 1]);

    // Once per run is enough, so now it ends.
    page.one('[data-week]').focus();
    await pad.push(PAD.a);
    await page.wait();
    expect(page.one('pv-hatchery-week-report')).not.toBeNull();
    await pad.push(PAD.b);
    await page.wait();
    expect(page.one('[role="dialog"]')).toBeNull();
    expect(page.state().week).toBe(2);
    await vi.waitFor(() => expect(page.focus().id).toBe('hatchery-week'));
  });

  it('ends the week with Start', async () => {
    const page = await inWeek(inRun(FAMILY, [], { places: [1, 2, null] }));
    await pad.push(PAD.start);
    await page.wait();
    expect(page.state().week).toBe(2);
    // The report is a dialog: it keeps the button away from the next week.
    await pad.push(PAD.start);
    await page.wait();
    expect(page.state().week).toBe(2);
  });

  it('names the keys again once the gamepad is gone', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await pad.push(DPAD.down);
    await vi.waitFor(() => expect(page.text('[data-tip] kbd')).toBe('X'));
    await pad.pullOut();
    await vi.waitFor(() => expect(page.text('[data-tip] kbd')).toBe('T'));
  });

  it('goes back to the start from the result', async () => {
    const page = await inWeek(inRun(FAMILY, [], { week: 13, phase: 'closing' }));
    await page.press('[data-week]');
    expect(page.one('pv-hatchery-end')).not.toBeNull();
    await pad.push(PAD.b);
    await page.wait();
    expect(page.one('pv-hatchery-start')).not.toBeNull();
  });
});

describe('Hatchery without the page', () => {
  beforeEach(start);
  afterEach(end);

  it('hears no key any more once it is closed', async () => {
    const page = await inWeek(inRun([...FAMILY, animal('plusle', 'f', [], { id: 9 })], []));
    const { hatchery } = page;
    page.fixture.destroy();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n' }));
    expect(hatchery.state()!.week).toBe(1);
  });
});
