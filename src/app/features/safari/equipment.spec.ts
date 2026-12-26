/** Rank, equipment and binoculars: what stars bring, and that the daily run never sees any of it. */
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DE_DATA_SAFARI } from '../../core/i18n/de.data.safari';
import { appStore } from '../../core/storage/envelope-store';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { EMPTY_SAFARI_META, SAFARI_META_KEY } from '../../game/modes/safari/meta';
import { EASY, PIKACHU, freeSeed, stateOf } from '../../game/modes/safari/safari.testing';
import type { Catch, SafariMeta, SafariState } from '../../game/modes/safari/types';
import { loaders, meeting, mountPage, save } from './page.testing';

const BAG: Catch[] = [{ id: EASY, p: 30, a: 1 }];
/** With binoculars, two uses left. */
const glass = (over: Partial<SafariState> = {}) => ({ kit: 6, looks: 2, ...over });

describe('rank and equipment of the Safari', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: loaders().providers });
  });
  afterEach(() => {
    document.querySelectorAll('pv-safari').forEach((one) => one.remove());
    vi.restoreAllMocks();
  });

  /** Progress as v3.8.0 saved it: it knows no chosen rank. */
  const earned = (over: Partial<SafariMeta>) => {
    const old: Partial<Record<keyof SafariMeta, unknown>> = { ...EMPTY_SAFARI_META, ...over };
    if (!over.pick) delete old.pick;
    appStore.write(SAFARI_META_KEY, old);
  };
  const words = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
  const resumed = async (state: SafariState, seed?: string) => {
    save(state, seed);
    const page = await mountPage();
    await page.press('Resume');
    return page;
  };

  it('shows a beginner none of it', async () => {
    const { el } = await mountPage();
    for (const part of ['pv-safari-rank-picker', 'pv-safari-kit', '.album', '.name small']) {
      expect(el.querySelector(part), part).toBeNull();
    }
  });

  it('opens after the first expedition the book and the way to the first piece', async () => {
    earned({ runs: 1, stars: 1, best: 420, book: { 290: [16, 19] } });
    const { el } = await mountPage();
    expect(words(el.querySelector('.album'))).toBe('Safari book 2 of 612 species');
    expect(words(el.querySelector('[data-region="kanto"] .name'))).toBe(
      'Kanto Safari book: 2 of 135 2/135',
    );
    expect(words(el.querySelector('.record'))).toContain('2 more stars for: Extra ball');
    expect(words(el.querySelector('.record'))).toContain('2 stars in one expedition open rank 2.');
    expect(el.querySelector('pv-safari-rank-picker')).toBeNull();
    expect(words(el)).not.toContain('Your equipment');
  });

  it('says beside the regions which equipment the stars brought, and what it does', async () => {
    earned({ runs: 12, stars: 50, rank: 3 });
    const { el } = await mountPage();
    const kit = el.querySelector('.where pv-safari-kit')!;
    expect(words(kit.querySelector('summary'))).toMatch(
      /^Your equipment for 50 stars Extra ball .*Binoculars .*Second look$/,
    );
    expect(kit.querySelectorAll('li')).toHaveLength(6);
    // With the second look, "once" would be wrong.
    expect(words(kit)).toContain('You can use the binoculars twice per expedition.');
    expect(words(kit)).not.toMatch(/once/i);
  });

  it('says on every rank what ranks are for and how the next one opens', async () => {
    earned({ runs: 5, stars: 5, rank: 2 });
    const { el, settle } = await mountPage();
    const picker = el.querySelector('pv-safari-rank-picker')!;
    const sentences = [
      'Higher ranks are harder: fewer balls, more risk.',
      '2 stars in one expedition on rank 2 open rank 3.',
    ];
    for (const rank of [0, 1]) {
      picker.querySelectorAll<HTMLElement>('[role=radio]')[rank]!.click();
      await settle();
      for (const text of sentences) expect(words(picker), `rank ${rank + 1}`).toContain(text);
    }
    // Who only hears "Rank 2" hears what it changes as well.
    expect(words(picker.querySelector('[aria-live="polite"]'))).toContain('Balls 19');
    const about = picker.querySelector('[role=radiogroup]')!.getAttribute('aria-describedby')!;
    expect(words(document.getElementById(about))).toContain(sentences[0]);
  });

  it('explains the binoculars on the way until they were used once', async () => {
    earned({ runs: 12, stars: 20 });
    const start = stateOf({ kit: 4, looks: 1 });
    const { el, press, act, live, key, fixture } = await resumed(start);
    await press('Set off');
    const hint = /^New: the binoculars beside the ways/;
    expect(words(el.querySelector('.said'))).toMatch(hint);
    expect(live()).toMatch(hint);
    expect(key('f').title).toBe('Binoculars, uses left: 1');
    await act('f');
    expect(el.querySelector('.said')).toBeNull();
    fixture.destroy();
    el.remove();
    const next = await resumed(start);
    await next.press('Set off');
    expect(next.el.querySelector('.said')).toBeNull();
  });

  it('gives at once what was earned since v3.8.0', async () => {
    earned({ runs: 12, stars: 16, rank: 3, best: 900 });
    const { el, press, safari, settle } = await mountPage();
    expect(el.querySelectorAll('pv-safari-kit li')).toHaveLength(3);
    const ranks = [...el.querySelectorAll<HTMLElement>('pv-safari-rank-picker [role=radio]')];
    expect(ranks.map(words)).toEqual(['Rank 1', 'Rank 2', 'Rank 3']);
    expect(ranks[0]!.getAttribute('aria-checked')).toBe('true');
    ranks[2]!.click();
    await settle();
    expect(words(el.querySelector('pv-safari-rank-picker'))).toContain('Balls 19');
    expect(words(el.querySelector('pv-safari-rank-picker'))).toContain('+2.5% risk per step');
    await press('Johto');
    expect(safari.state()).toMatchObject({ rank: 3, kit: 3, balls: 19, bait: 5, looks: 1 });
    // The choice stays, also after a reload.
    expect(appStore.read(SAFARI_META_KEY, null, (v) => v as SafariMeta)!.pick).toBe(3);
  });

  it('keeps the daily run on rank 1 without equipment', async () => {
    earned({ runs: 40, stars: 60, rank: 5, pick: 5 });
    const { press, safari, el } = await mountPage();
    await press('Start the Daily Safari');
    expect(safari.state()).toMatchObject({ rank: 1, kit: 0, balls: 20, bait: 4, looks: 0 });
    await press('Set off');
    expect(el.querySelector('.look')).toBeNull();
  });

  it('ignores a rank that is not open', async () => {
    earned({ runs: 3, rank: 2, pick: 5 });
    const { safari } = await mountPage();
    expect(safari.meta().pick).toBe(2);
    safari.pickRank(4);
    expect(safari.meta().pick).toBe(2);
  });

  it('tells at the end which rank and which equipment the stars brought', async () => {
    earned({ runs: 4, stars: 6, rank: 1 });
    const { el, press, live } = await resumed(
      stateOf({ walks: 9, steps: 9, camps: 1, banked: 700, done: BAG }),
    );
    await press('End the expedition');
    TestBed.inject(ConfirmService).answer(true);
    await vi.waitFor(() => expect(el.querySelectorAll('p.won')).toHaveLength(2));
    expect(words(el.querySelector('p.won'))).toMatch(/^New equipment: Binoculars They show/);
    expect(live()).toMatch(/New equipment: Binoculars\. Rank 2 is open!$/);
    // The sentence names the button below it that leads to the choice, in both languages.
    const button = 'Another region';
    const where = `You can choose it under “${button}” when you want it harder.`;
    expect(words(el.querySelectorAll('p.won')[1]!)).toBe(`Rank 2 is open! ${where}`);
    expect(DE_DATA_SAFARI[where]).toContain(DE_DATA_SAFARI[button]);
    await press(button);
    expect(el.querySelector('pv-safari-rank-picker')).not.toBeNull();
  });

  it('shows through the binoculars who really comes, on every way', async () => {
    const start = stateOf({ walks: 3, steps: 20, ...glass() });
    for (let i = 1; i <= 3; i++) {
      const page = await resumed(start, freeSeed(i));
      const { press, act, el, safari, type, live, wait } = page;
      await press('Set off');
      await type('f');
      await wait();
      expect(safari.state()).toMatchObject({ looks: 1, lookAt: 4, walks: 3 });
      expect(words(el.querySelector('.often'))).toBe('At the next step');
      expect(live()).toMatch(/^At the next step: On foot: .+; Rod: .+\. You may still get a scare/);
      const seen = safari.seenIn(safari.areas()![safari.state()!.at]);
      await act('3');
      expect(safari.state()!.meet).toMatchObject({ id: seen[0]!.id, level: seen[0]!.level });
      expect(safari.state()!.lookAt).toBe(0);
      expect(el.querySelector('.plate')).not.toBeNull();
      page.fixture.destroy();
      el.remove();
    }
  });

  it('turns from the Pokémon to the binoculars and back, and uses them up only once', async () => {
    const { el, key, act, safari, settle } = await resumed(
      meeting(PIKACHU, glass({ last: { t: 'missed', id: PIKACHU, p: 0 } })),
    );
    await act('f');
    expect(key('f').getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.plate')).toBeNull();
    // What the last ball did is old news now.
    expect(el.querySelector('.said')).toBeNull();
    key('f').click();
    await settle();
    expect(el.querySelector('.plate')).not.toBeNull();
    key('f').click();
    await settle();
    expect(el.querySelector('.plate')).toBeNull();
    expect(safari.state()!.looks).toBe(1);
    // A throw is about the Pokémon, so it comes back into the picture.
    key('1').click();
    await settle();
    expect(el.querySelector('.stand')).not.toBeNull();
  });

  it('stays on the way when they are used right after a scare', async () => {
    const { el, press, act } = await resumed(
      stateOf({ walks: 5, steps: 9, scares: 1, last: { t: 'scare', id: 0, p: 146 }, ...glass() }),
    );
    await press('Set off');
    await act('f');
    expect(el.querySelector('pv-safari-trail')).not.toBeNull();
    // Back at camp every area shows who waits there.
    await press('To camp');
    expect(el.querySelectorAll('pv-safari-camp .area .way').length).toBeGreaterThan(3);
  });

  it('says why they show nothing', async () => {
    const { key, settle, live } = await resumed(meeting(EASY, { kit: 2, looks: 0 }));
    expect(key('f').getAttribute('aria-disabled')).toBe('true');
    key('f').click();
    await settle();
    expect(live()).toBe('You have used your binoculars already.');
  });
});
