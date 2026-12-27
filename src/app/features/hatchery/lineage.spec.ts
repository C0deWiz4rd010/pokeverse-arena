/** The family tree: its address, the ways into it and out of it, and what it says of every heir. */
import { Location } from '@angular/common';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { FAMILY, dexOf, moveId } from '../../game/modes/hatchery/hatchery.testing';
import { EMPTY_HATCHERY_META, HATCHERY_META_KEY } from '../../game/modes/hatchery/meta';
import type { HatcheryMeta } from '../../game/modes/hatchery/types';
import { PAD } from '../poker/pad';
import { DPAD, plugIn } from './pad.testing';
import { SEED, hurry, inRun, loaders, mountPage, save } from './page.testing';

const [PIKACHU, TOGETIC, EEVEE] = [dexOf('pikachu'), dexOf('togetic'), dexOf('eevee')];
const LINEAGE: HatcheryMeta['lineage'] = [
  { dex: PIKACHU, nature: 3, moves: [{ id: moveId('wish'), links: 2 }], from: [PIKACHU, TOGETIC] },
  { dex: EEVEE, nature: 0, moves: [], from: [EEVEE, PIKACHU] },
];

describe('the family tree', () => {
  let stubs: ReturnType<typeof loaders>;
  beforeEach(() => {
    localStorage.clear();
    hurry();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  const played = (over: Partial<HatcheryMeta> = {}) =>
    appStore.write(HATCHERY_META_KEY, { ...EMPTY_HATCHERY_META, lineage: LINEAGE, ...over });
  const opened = async (url: string) => {
    // The app does this at its start; the back button of the browser needs it.
    TestBed.inject(Router).setUpLocationChangeListener();
    await TestBed.inject(Router).navigateByUrl(url);
    const page = await mountPage();
    /** Its part of the page is fetched, so it is waited for, never the time. */
    const isOpen = () => vi.waitFor(() => expect(page.one('pv-hatchery-lineage')).not.toBeNull());
    const isShut = () => vi.waitFor(() => expect(page.one('pv-hatchery-lineage')).toBeNull());
    return {
      ...page,
      isOpen,
      isShut,
      enter: async () => {
        page.one('.tree-link').click();
        await isOpen();
        await vi.waitFor(() => expect(page.focus().textContent.trim()).toBe('Family tree'));
      },
      url: () => TestBed.inject(Router).url,
    };
  };

  it('shows every heir, the newest first, with nature, moves and parents in words', async () => {
    played();
    const page = await opened('/hatchery?tree=all');
    await page.isOpen();
    const [first, second, ...more] = page
      .all('pv-hatchery-lineage li')
      .map((one) => one.textContent.replace(/\s+/g, ' ').trim());
    expect(more).toEqual([]);
    expect(first).toMatch(/^Eevee ?Nature: \w+ ?No special move ?Parents: Eevee and Pikachu$/);
    expect(second).toMatch(/^Pikachu ?Nature: \w+ ?Wish ?Parents: Pikachu and Togetic$/);
    expect(page.text('pv-hatchery-lineage header')).toContain('2 heirs');
  });

  it('opens from the start page and closes to it, with the focus on what was opened', async () => {
    played();
    const page = await opened('/hatchery');
    expect(page.text('.tree-link')).toBe('Family tree 2 heirs');
    await page.enter();
    expect(page.url()).toBe('/hatchery?tree=all');
    page.one('.back').click();
    await page.isShut();
    expect(page.url()).toBe('/hatchery');
    await vi.waitFor(() => expect(page.focus().classList).toContain('tree-link'));
  });

  it('closes with Escape, and with the back button of the browser', async () => {
    played();
    const page = await opened('/hatchery');
    await page.enter();
    await page.type('Escape');
    await page.isShut();
    await vi.waitFor(() => expect(page.focus().classList).toContain('tree-link'));
    await page.enter();
    TestBed.inject(Location).back();
    await page.isShut();
    expect(page.url()).toBe('/hatchery');
    // Escape means nothing where there is nothing to leave.
    await page.type('Escape');
    expect(page.url()).toBe('/hatchery');
  });

  it('adds nothing to the history on the way out when it was opened by its address', async () => {
    played();
    await TestBed.inject(Router).navigateByUrl('/play');
    const page = await opened('/hatchery?tree=all');
    await page.isOpen();
    page.one('.back').click();
    await page.isShut();
    expect(page.url()).toBe('/hatchery');
    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(page.url()).toBe('/play'));
  });

  it('moves with the gamepad, and B closes it', async () => {
    const pad = plugIn();
    played();
    const page = await opened('/hatchery');
    await page.enter();
    const scroll = vi.fn();
    vi.stubGlobal('scrollBy', scroll);
    await pad.push(DPAD.down);
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.calls[0]![0].top).toBeGreaterThan(0);
    await pad.push(PAD.b);
    await page.isShut();
    vi.unstubAllGlobals();
    pad.remove();
  });

  it('leaves the result behind it where it was', async () => {
    played({ settled: SEED, points: 700 });
    const last = inRun(FAMILY, [], { week: 13, phase: 'closing', points: 700 });
    save({ ...last, phase: 'end', closed: true });
    const page = await opened('/hatchery');
    await page.press('.last');
    expect(page.one('pv-hatchery-end')).not.toBeNull();
    await page.enter();
    page.one('.back').click();
    await page.isShut();
    expect(page.one('pv-hatchery-end')).not.toBeNull();
    await vi.waitFor(() => expect(page.focus().classList).toContain('tree-link'));
  });

  it('says where heirs come from when somebody opens it too early', async () => {
    const page = await opened('/hatchery?tree=all');
    await page.isOpen();
    expect(page.text('pv-hatchery-lineage header')).toContain('Nobody is here yet.');
    page.one('.back').click();
    await page.isShut();
    // There is no link to go back to.
    await vi.waitFor(() => expect(page.focus().id).toBe('hatchery-start'));
  });

  it('can be left without the internet, and opens once it is back', async () => {
    played();
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    const page = await opened('/hatchery?tree=all');
    expect(page.text('.notice')).toContain('needs the internet once');
    page.one('.notice .btn-primary').click();
    await page.isOpen();
    page.one('.back').click();
    await page.isShut();
  });

  it('has the focus on the reason when its part of the app cannot be fetched', async () => {
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
    played();
    const page = await opened('/hatchery');
    page.one('.tree-link').click();
    await page.settle();
    expect(page.focus()).toBe(document.body);
    const [block] = await page.fixture.getDeferBlocks();
    await block!.render(DeferBlockState.Error);
    await page.settle();
    // The element itself: the text of the whole page has these words as well.
    expect(page.focus()).toBe(page.one('.notice p'));
    expect(page.focus().textContent).toBe('The family tree needs the internet once.');
    await page.type('Escape');
    await vi.waitFor(() => expect(page.focus().classList).toContain('tree-link'));
  });

  it('survives a damaged save: only what is damaged is missing', async () => {
    appStore.write(HATCHERY_META_KEY, {
      ...EMPTY_HATCHERY_META,
      points: 4000,
      lineage: [{ dex: -1 }, ...LINEAGE, 'x'],
    });
    const page = await opened('/hatchery');
    expect(page.text('.tree-link')).toBe('Family tree 2 heirs');
    expect(page.text('pv-hatchery-gifts')).toContain('You start with 150 Taler.');
  });
});
