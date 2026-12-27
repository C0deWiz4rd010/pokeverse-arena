import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA, FAMILY, animal, moveId, order } from '../../game/modes/hatchery/hatchery.testing';
import type { Animal, Egg, HatcheryState } from '../../game/modes/hatchery/types';
import { hear, hurry, inRun, loaders, mountPage, save, savedMeta, savedRun } from './page.testing';

const WISH = moveId('wish');
/** Pikachu ♂ 10 with Wish has hatched; he is needed for Eevee and also fits the second order. */
const SON = animal('pikachu', 'm', ['wish'], { id: 10, gen: 1, nature: 3 });
const torn = (over: Partial<HatcheryState> = {}) =>
  inRun(
    [...FAMILY, SON],
    [order('eevee', ['wish'], { due: 9 }), order('pikachu', [], { no: 2, due: 9 })],
    { week: 6, pairs: [[1, 2, 'm']], ...over },
  );

describe('HatcheryComponent', () => {
  let stubs: ReturnType<typeof loaders>;
  let clock: ReturnType<typeof hurry>;
  beforeEach(() => {
    localStorage.clear();
    clock = hurry();
    // The cry of who has hatched; the test browser has no sound.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue();
    stubs = loaders();
    TestBed.configureTestingModule({ providers: stubs.providers });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  /** The page in the week of this state. */
  const inWeek = async (state: HatcheryState) => {
    save(state);
    const page = await mountPage();
    await page.press('[data-resume]');
    return page;
  };
  const answer = async (page: Awaited<ReturnType<typeof mountPage>>, yes: boolean) => {
    page.one(`[role="alertdialog"] ${yes ? '.confirm' : '.ghost'}`).click();
    await page.wait();
  };

  it('leads from the start over the choice into the first week', async () => {
    const page = await mountPage();
    await page.press('[data-new]');
    expect(page.focus().id).toBe('hatchery-pick');
    await page.wait();
    // Too few animals: the press is answered, not ignored.
    await page.press('[data-go]');
    expect(page.live()).toBe('Choose 6 more');
    expect(page.state().phase).toBe('pick');
    await page.press('[data-suggest]');
    await vi.waitFor(() => expect(page.one('.sure').dataset['sure']).toBe('certain'));
    expect(page.all('[data-offer][aria-pressed="true"]')).toHaveLength(6);
    // A seventh is told why not.
    await page.press('[data-offer][aria-pressed="false"]');
    expect(page.all('[data-offer][aria-pressed="true"]')).toHaveLength(6);
    expect(page.live()).toContain('You have 6 already');
    // The answer stands in the bar, which is always in sight, until the choice changes.
    expect(page.text('.bar .refusal')).toContain('You have 6 already');
    await page.press('[data-offer][aria-pressed="true"]');
    expect(page.one('.refusal')).toBeNull();
    await page.press('[data-suggest]');
    await vi.waitFor(() => expect(page.one('.sure').dataset['sure']).toBe('certain'));
    await page.press('[data-go]');
    expect(page.state()).toMatchObject({ phase: 'week', week: 1 });
    expect(page.focus().id).toBe('hatchery-week');
  });

  it('leads the focus over the empty places to the end of the week', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    expect(page.focus().id).toBe('hatchery-week');
    await page.press('[data-place="1"]');
    await page.press('[role="dialog"] [data-animal="1"]');
    expect(page.focus().dataset['place']).toBe('2');
    expect(page.live()).toBe('Now choose a partner for Pikachu ♀.');
    await page.press('[data-place="2"]');
    await page.press('[role="dialog"] [data-animal="2"]');
    expect(page.focus()).toBe(page.one('[data-week]'));
    expect(page.state().places).toEqual([1, 2, null]);
    expect(page.live()).toBe('They fit: both are in the group Fairy.');
  });

  it('shows who fits first, all others with the reason, and can leave a place empty', async () => {
    const nest = { places: [1, 2, null] } as const;
    const page = await inWeek(inRun([...FAMILY, SON], [order('eevee', ['wish'])], nest));
    await page.press('[data-place="2"]');
    const rows = () =>
      page.all('[role="dialog"] [data-animal]').map(({ dataset }) => dataset['animal']);
    expect(rows()).toEqual(['10']);
    expect(page.text('[role="dialog"] [data-animal="10"] .what')).toContain('Child: Pikachu');
    await page.press('[role="dialog"] button.all');
    expect(rows()).toEqual(['10', '3']);
    expect(page.text('[role="dialog"] [data-animal="3"] .what')).toBe('Both are female.');
    // The pressed button is gone; without the focus Escape would do nothing.
    expect(page.focus().dataset['animal']).toBe('3');
    await page.press('[role="dialog"] .leave');
    expect(page.state().places).toEqual([1, null, null]);
    expect(page.focus().dataset['place']).toBe('2');
  });

  const ditto = (id: number) => animal('ditto', 'n', [], { id });
  it.each<[string, Animal, Animal]>([
    ['Now choose a partner for Pikachu ♀.', FAMILY[0], FAMILY[0]],
    ['They fit: both are in the group Fairy.', FAMILY[0], FAMILY[1]],
    [
      'They fit: both are in the groups Field, Fairy.',
      FAMILY[0],
      animal('pikachu', 'm', [], { id: 5 }),
    ],
    ['They fit: Ditto fits every Pokémon. The child will be Togetic.', ditto(5), FAMILY[1]],
    ['Two Ditto never lay an egg.', ditto(5), ditto(6)],
    [
      'Magnemite has no sex and only fits Ditto.',
      FAMILY[0],
      animal('magnemite', 'n', [], { id: 5 }),
    ],
    ['Both are female.', FAMILY[0], FAMILY[2]],
    ['Both are male.', FAMILY[1], SON],
    ['They share no egg group: Field / Flying, Fairy.', FAMILY[2], FAMILY[1]],
  ])('says about a pair: %s', async (text, a, b) => {
    const stable = a === b ? [a] : [a, b];
    const places = [a.id, a === b ? null : b.id, null] as const;
    const page = await inWeek(inRun(stable, [], { places }));
    expect(page.text('.pair .why')).toBe(text);
    // Both places point to the sentence.
    expect(page.one('[data-place="1"]').getAttribute('aria-describedby')).toBe('pair-0');
    const isPair = text.startsWith('They fit');
    expect(!!page.one('.pair .egg')).toBe(isPair);
  });

  it('ends the week, tells who has hatched, and goes on at the heading', async () => {
    const page = await inWeek(inRun(FAMILY, [], { places: [1, 2, null] }));
    await page.press('[data-week]');
    expect(page.question()).toBe('');
    expect(page.state().week).toBe(2);
    const report = page.text('pv-hatchery-week-report');
    expect(report).toContain('Week 2 begins');
    expect(report).toMatch(/Pikachu [♀♂] has hatched!/);
    expect(page.focus().textContent).toContain('Continue');
    // With the focus the ears get all of it.
    const about = document.getElementById(page.focus().getAttribute('aria-describedby')!)!;
    expect(about.textContent).toMatch(/Pikachu [♀♂] has hatched!/);
    expect(about.textContent).toContain('New order: Pikachu.');
    await page.press('pv-hatchery-week-report .btn-primary');
    expect(page.focus().id).toBe('hatchery-week');
    expect(page.one('[role="dialog"]')).toBeNull();
  });

  it('asks once per run before a week without a pair', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await page.press('[data-week]');
    expect(page.question()).toContain('End the week without a pair?');
    await answer(page, false);
    expect(page.state().week).toBe(1);
    await page.press('[data-week]');
    expect(page.question()).toBe('');
    expect(page.state().week).toBe(2);
  });

  it('takes the second half of a double tap for no answer', async () => {
    clock.mockRestore();
    const page = await inWeek(inRun(FAMILY, []));
    page.one('[data-week]').click();
    await vi.waitFor(() => expect(page.question()).not.toBe(''));
    page.one('[role="alertdialog"] .backdrop').click();
    await page.settle();
    expect(page.question()).toContain('End the week without a pair?');
    page.one('[role="alertdialog"] .confirm').click();
    await page.wait();
    expect(page.state().week).toBe(1);
    // Read and answered: only now it counts as asked.
    await answer(page, false);
    expect(page.question()).toBe('');
    await page.press('[data-week]');
    expect(page.state().week).toBe(2);
  });

  it('asks again when another tab took the question away', async () => {
    const state = inRun(FAMILY, []);
    const page = await inWeek(state);
    await page.press('[data-week]');
    save({ ...state, rev: 7 });
    hear();
    await page.wait();
    expect(page.question()).toBe('');
    await page.press('[data-week]');
    expect(page.question()).toContain('End the week without a pair?');
  });

  it('ignores a tap from the time of the lock that arrives after it', async () => {
    const page = await inWeek(inRun([...FAMILY, SON], []));
    const early = new Event('early').timeStamp;
    await page.press('[data-place="1"]');
    await page.wait();
    const row = page.one('[role="dialog"] [data-animal="1"]');
    const tap = new MouseEvent('click', { bubbles: true, cancelable: true });
    Object.defineProperty(tap, 'timeStamp', { value: early });
    row.dispatchEvent(tap);
    await page.wait();
    expect(page.state().places).toEqual([null, null, null]);
    row.click();
    await page.wait();
    expect(page.state().places).toEqual([1, null, null]);
  });

  it('presses nothing in a dialog that has just opened', async () => {
    clock.mockRestore();
    const page = await inWeek(inRun([...FAMILY, SON], []));
    const tapTwice = async (first: string, second: string) => {
      page.one(first).click();
      await vi.waitFor(() => expect(page.one(second)).not.toBeNull());
      page.one(second).click();
      await page.wait();
    };
    await tapTwice('[data-place="1"]', '[role="dialog"] [data-animal="1"]');
    expect(page.state().places).toEqual([null, null, null]);
    expect(page.one('[role="dialog"]')).not.toBeNull();
    // Closed with a double tap: nothing behind it is pressed.
    await tapTwice('[role="dialog"] .backdrop', '[data-week]');
    expect([page.state().week, page.question()]).toEqual([1, '']);

    await page.press('[data-train]');
    await tapTwice('[role="dialog"] [data-animal="1"]', '[role="dialog"] .move');
    expect(page.state().train).toBeNull();
    await page.type('Escape');

    await page.press('#tab-stable');
    await tapTwice('pv-hatchery-stable [data-animal="3"]', '[data-menu="place-1"]');
    expect(page.state().places).toEqual([null, null, null]);
    await tapTwice('[data-menu="details"]', '[data-menu="sell"]');
    expect(page.state().stable).toHaveLength(4);
    // After the pause the button works, so it was the pause that held it back.
    await page.press('[data-menu="sell"]');
    expect(page.state().stable).toHaveLength(3);
  });

  it('answers aloud and in sight while the menu of an animal is open', async () => {
    const page = await inWeek(inRun([...FAMILY, SON], [], { places: [1, null, null] }));
    const isDeaf = () => !!page.el.querySelector('[aria-live]')!.closest('[inert]');
    await page.press('#tab-stable');
    await page.press('pv-hatchery-stable [data-animal="2"]');
    expect(page.el.querySelector('.run')!.closest('[inert], [aria-hidden]')).not.toBeNull();
    expect(isDeaf()).toBe(false);
    await page.press('[data-menu="details"]');
    await page.press('[data-menu="judge"]');
    expect(page.live()).toBe(
      'The judge has looked at Togetic ♂. HP 10 · Attack 10 · Defense 10 · Sp. Atk 10 · Sp. Def 10 · Speed 10',
    );
    expect(page.text('[role="dialog"] .answer')).toBe('The judge has looked at Togetic ♂.');
    // Nobody is with it in the nest, so no child gets its nature yet.
    await page.press('[data-menu="everstone"]');
    expect(page.live()).toBe(
      'Togetic ♂ holds the Everstone now. It works once Togetic ♂ is in the nest with a partner that fits.',
    );
    await page.type('Escape');
    await page.press('pv-hatchery-stable [data-animal="2"]');
    await page.press('[data-menu="place-2"]');
    await page.press('[data-item-of="2"]');
    await page.press('[data-item-of="2"]');
    expect(page.live()).toMatch(/^The Everstone makes sure: the child will be /);
  });

  it('tells which move goes when a fifth is learnt', async () => {
    const slugs = ['charm', 'sweet-kiss', 'fake-out', 'present'];
    const pupil = animal('pikachu', 'f', slugs, { id: 6 });
    const page = await inWeek(inRun([...FAMILY, pupil], []));
    await page.press('[data-train]');
    await page.press('[role="dialog"] [data-animal="6"]');
    const loss = 'It has four moves already, so it forgets Charm for it.';
    expect(page.text('[role="dialog"] .loss')).toBe(loss);
    expect(page.focus().getAttribute('aria-describedby')).toBe('lesson-loss');
    await page.press(`[data-move="${moveId('agility')}"]`);
    expect(page.live()).toBe(`Pikachu ♀ is learning Agility. ${loss}`);
    expect(page.text('[data-train]')).toContain(loss);
    await page.press('[data-week]');
    await answer(page, true);
    expect(page.text('pv-hatchery-week-report')).toContain(
      'Pikachu ♀ has learned Agility. It has forgotten Charm for it.',
    );
  });

  it('says why a week has brought nothing', async () => {
    const page = await inWeek(inRun(FAMILY, [], { places: [1, 3, null] }));
    await page.press('[data-week]');
    await answer(page, true);
    expect(page.text('#hatchery-report [data-line="none"]')).toBe(
      'No new egg: no pair that fits was in the nest.',
    );
  });

  it('names the order that ran out', async () => {
    const orders = [
      order('eevee', ['wish'], { due: 1 }),
      order('magnemite', [], { no: 2, due: 1 }),
    ];
    const page = await inWeek(inRun(FAMILY, orders, { places: [1, 2, null] }));
    await page.press('[data-week]');
    if (page.question()) await answer(page, true);
    expect(page.all('[data-line="gone"]').map((one) => one.textContent.trim())).toEqual([
      'The client for Eevee · Wish did not want to wait any longer.',
      'The client for Magnemite did not want to wait any longer.',
    ]);
  });

  /** The weeks that an egg of Eevee takes. */
  const slowEgg = (left: number): Egg => ({
    ...animal('eevee', 'm', [], { id: 30, gen: 1, from: [FAMILY[2].dex, SON.dex] }),
    left,
    sure: false,
  });

  it('promises on the week button only what will come', async () => {
    const ahead = async (state: HatcheryState) => {
      const page = await inWeek(state);
      const text = page.all('[data-week] small').map((one) => one.textContent.trim());
      TestBed.resetTestingModule();
      document.body.innerHTML = '';
      TestBed.configureTestingModule({ providers: stubs.providers });
      return text;
    };
    const quick = { places: [1, 2, null] } as const;
    expect(await ahead(inRun(FAMILY, [], quick))).toEqual(['Pikachu hatches']);
    const eggs = [slowEgg(1)];
    expect(await ahead(inRun(FAMILY, [], { ...quick, eggs, nextId: 31 }))).toEqual([
      '2 eggs hatch',
    ]);
    const slow = { places: [3, 10, null] } as const;
    expect(await ahead(inRun([...FAMILY, SON], [], slow))).toEqual(['A new egg is coming']);
    expect(await ahead(inRun([...FAMILY, SON], [], { ...slow, week: 12 }))).toEqual([]);
    const crowd = Array.from({ length: 16 }, (_, i) =>
      animal('magnemite', 'n', [], { id: 40 + i }),
    );
    expect(await ahead(inRun([...FAMILY, SON, ...crowd], [], slow))).toEqual([]);
  });

  it('does not promise an egg that comes after the closing day', async () => {
    const plain = order('eevee', [], { no: 2 });
    const page = await inWeek(
      inRun([...FAMILY, SON], [plain], { places: [3, 10, null], week: 12 }),
    );
    expect(page.text('.pair .why')).toBe(
      'Too late: this egg would not hatch in this run any more.',
    );
    expect(page.text('.pair')).not.toContain('That is ordered!');
    await page.press('[data-week]');
    const report = page.text('#hatchery-report');
    expect(report).toContain('A new egg: Eevee. It will not hatch in this run any more.');
    expect(report).not.toMatch(/Hatches in/);
    await page.press('pv-hatchery-week-report .btn-primary');
    // Nobody can breed or learn now, so nothing is asked for that needs it.
    expect(page.text('[data-order="2"] .sure')).toBe('Not possible with this stable');
    expect(page.all('[data-need]')).toHaveLength(0);
    expect(page.text('[data-order="2"]')).not.toContain('in the egg');
  });

  it('says so when no order is open', async () => {
    const page = await inWeek(inRun(FAMILY, [], { week: 11 }));
    expect(page.text('pv-hatchery-order-strip .empty')).toBe('No order is open right now.');
    await page.press('[data-tip]');
    expect(page.text('.said')).toBe('Tip: no order is open. End the week or try something out!');
    await page.press('#tab-orders');
    expect(page.text('pv-hatchery-orders .none')).toBe('No order is open right now.');
  });

  it('keeps the words on a button in its spoken name', async () => {
    const visitors = [animal('magnemite', 'n', [], { id: 50 }), null];
    const page = await inWeek(torn({ visitors, nextId: 51, money: 500 }));
    await page.press('#tab-stable');
    expect(page.one('[data-buy="0"]').getAttribute('aria-label')).toBeNull();
    expect(page.text('[data-buy="0"]')).toBe('Buy for 80 Taler: Magnemite');
    expect(page.text('[data-upgrade="third"]')).toBe('Buy for 300 Taler: Third place');
    await page.press('#tab-orders');
    expect(page.one('[data-deliver="2"]').getAttribute('aria-label')).toBeNull();
    expect(page.text('[data-deliver="2"]')).toMatch(/^Deliver Pikachu ♂ · \d+ points$/);
  });

  describe('asks before a press that makes a certain order uncertain', () => {
    const LOST = 'If you do this, the order for Eevee is no longer certain.';
    /** Nothing happens with "no", and what was pressed with "yes". */
    const expectAsked = async (
      page: Awaited<ReturnType<typeof mountPage>>,
      selector: string,
      done: (state: HatcheryState) => boolean,
    ) => {
      const { rev } = page.state();
      await page.press(selector);
      expect(page.question()).toContain(LOST);
      await answer(page, false);
      expect(page.state().rev).toBe(rev);
      await page.press(selector);
      await answer(page, true);
      expect(page.question()).toBe('');
      expect(done(page.state())).toBe(true);
    };

    it('deliver', async () => {
      const page = await inWeek(torn());
      await page.press('#tab-orders');
      await expectAsked(page, '[data-deliver="2"]', ({ delivered }) => delivered.length === 1);
    });

    it('forget', async () => {
      const page = await inWeek(torn());
      await page.press('#tab-stable');
      await page.press('pv-hatchery-stable [data-animal="10"]');
      await page.press('[data-menu="details"]');
      await expectAsked(
        page,
        `[data-forget="${WISH}"]`,
        ({ stable }) => stable.find(({ id }) => id === 10)!.moves.length === 0,
      );
      // The sheet is still open, and the keyboard has not lost its place.
      // It comes back with the next picture, which a slow computer draws after the lock.
      await vi.waitFor(() => expect(page.one('[role="dialog"]').contains(page.focus())).toBe(true));
    });

    it('sell', async () => {
      const page = await inWeek(torn());
      await page.press('#tab-stable');
      await page.press('pv-hatchery-stable [data-animal="10"]');
      await page.press('[data-menu="details"]');
      await expectAsked(
        page,
        '[data-menu="sell"]',
        ({ stable }) => !stable.some(({ id }) => id === 10),
      );
      expect(page.one('[role="dialog"]')).toBeNull();
    });

    it('end the week', async () => {
      const page = await inWeek(torn());
      await expectAsked(page, '[data-week]', ({ week }) => week === 7);
    });

    it('buy', async () => {
      // Seventeen animals: the visitor takes the place of an egg on the way to Eevee.
      const crowd = Array.from({ length: 14 }, (_, i) =>
        animal('magnemite', 'n', [], { id: 20 + i }),
      );
      const visitors = [animal('magnemite', 'n', [], { id: 50 }), null];
      const orders = [order('eevee', ['wish'], { due: 9 })];
      const state = inRun([...FAMILY, ...crowd], orders, { visitors, nextId: 51, money: 500 });
      const page = await inWeek(state);
      await page.press('#tab-stable');
      await expectAsked(page, '[data-buy="0"]', ({ stable }) => stable.length === 18);
    });
  });

  it('delivers without a question when nothing is lost, and shows the orders', async () => {
    const page = await inWeek(torn({ orders: [order('pikachu', [], { no: 2, due: 9 })] }));
    // The tab tells that something is ready.
    expect(page.text('#tab-orders')).toContain('1 ready');
    await page.press('#tab-orders');
    await page.press('[data-deliver="2"]');
    expect(page.question()).toBe('');
    expect(page.state().delivered).toHaveLength(1);
    const news = page.state().orders[0];
    expect(page.focus().dataset['order'] ?? page.focus().id).toBe(
      news ? String(news.no) : 'hatchery-orders',
    );
    expect(page.live()).toContain('Pikachu ♂ is happy in its new home!');
  });

  it('says why an order is lost although everybody for it is there', async () => {
    const page = await inWeek(inRun(FAMILY, [order('eevee', ['wish'], { due: 1 })]));
    await page.press('#tab-orders');
    expect(page.text('[data-order="1"] .sure')).toBe('Not possible with this stable');
    expect(page.all('[data-order="1"] [data-need="here"]')).toHaveLength(2);
    expect(page.text('[data-order="1"]')).toContain('But the weeks left are too few');
    await page.press('[data-dismiss="1"]');
    expect(page.state().orders.some(({ no }) => no === 1)).toBe(false);
  });

  it('tells the tip with the first press and does it with the second', async () => {
    const page = await inWeek(inRun(FAMILY, [order('eevee', ['wish'], { due: 9 })]));
    await page.press('[data-tip]');
    expect(page.text('.said')).toMatch(/^Tip: put Pikachu ♀ and Togetic ♂ together\./);
    expect(page.state().places).toEqual([null, null, null]);
    expect(page.text('[data-tip] .what')).toBe('Do it');
    await page.press('[data-tip]');
    expect(page.state().places.slice(0, 2).sort()).toEqual([1, 2]);
    expect(page.focus()).toBe(page.one('[data-week]'));
    await page.press('[data-tip]');
    expect(page.text('.said')).toContain('End the week!');
    // The end of the week has its own button.
    expect(page.text('[data-tip] .what')).toBe('Tip');
  });

  it('leads a tip for a training to the nest, and leaves the focus alone after that', async () => {
    const pupil = animal('plusle', 'f', [], { id: 6 });
    const page = await inWeek(inRun([...FAMILY, pupil], []));
    const move = [...DATA.lines.get(pupil.dex)!.level][0]!;
    await page.press('#tab-orders');
    vi.spyOn(page.hatchery, 'tip').mockReturnValue({ t: 'train', id: 6, move });
    await page.press('[data-tip]');
    await page.press('[data-tip]');
    expect(page.state().train).toEqual([6, move]);
    expect(page.one('#tab-nest').getAttribute('aria-selected')).toBe('true');
    expect(page.focus()).toBe(page.one('[data-train]'));
    for (const tab of ['#tab-orders', '#tab-nest']) {
      await page.press(tab);
      expect(page.focus()).toBe(page.one(tab));
    }
  });

  it('forgets a place for the focus that does not come', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await page.press('#tab-orders');
    page.fixture.componentInstance['wanted'].set('[data-train]');
    await page.wait();
    expect(page.focus()).toBe(page.one('#tab-orders'));
    await page.press('#tab-nest');
    expect(page.focus()).toBe(page.one('#tab-nest'));
    // Nobody is left without a focus either.
    page.focus().blur();
    page.fixture.componentInstance['wanted'].set('#nowhere');
    await page.wait();
    expect(page.focus().id).toBe('hatchery-week');
  });

  it('counts a double press once', async () => {
    clock.mockRestore();
    const page = await inWeek(inRun(FAMILY, [], { places: [1, 2, null] }));
    page.one('[data-week]').click();
    page.one('[data-week]').click();
    await page.wait();
    page.one('[data-week]').click();
    await page.wait();
    expect(page.state().week).toBe(3);
  });

  it('teaches a move, and takes the pupil out of the nest for it', async () => {
    const pupil = animal('plusle', 'f', [], { id: 6 });
    const page = await inWeek(inRun([...FAMILY, pupil], [], { places: [6, 2, null] }));
    await page.press('[data-train]');
    await page.press('[role="dialog"] [data-animal="6"]');
    expect(page.focus().dataset['move']).toBeTruthy();
    expect(page.text('[role="dialog"]')).toContain('Plusle ♀ leaves the nest for it.');
    const move = Number(page.focus().dataset['move']);
    await page.press(`[data-move="${move}"]`);
    expect(page.state()).toMatchObject({ places: [null, 2, null], train: [6, move] });
  });

  it('closes what is about an older state when another tab plays on', async () => {
    const state = inRun(FAMILY, []);
    const page = await inWeek(state);
    await page.press('[data-place="1"]');
    save({ ...state, rev: 7, places: [3, null, null] });
    hear();
    await page.wait();
    expect(page.one('[role="dialog"]')).toBeNull();
    expect(page.text('[data-place="1"]')).toContain('Eevee');
    expect(page.text('.said')).toBe('Updated from another tab.');
  });

  it('answers a press that is not possible now', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    await page.press('#tab-stable');
    await page.press('[data-upgrade="third"]');
    expect(page.text('.said')).toBe('You need 200 more Taler for that.');
    // The answer belongs to its tab.
    await page.press('#tab-orders');
    expect(page.one('.said')).toBeNull();
  });

  it('moves along the tabs with the arrows', async () => {
    const page = await inWeek(inRun(FAMILY, []));
    page.one('#tab-nest').focus();
    await page.type('ArrowRight');
    expect(page.focus().id).toBe('tab-stable');
    expect(page.one('#tab-stable').getAttribute('aria-selected')).toBe('true');
    await page.type('End');
    expect(page.focus().id).toBe('tab-orders');
    await page.type('ArrowRight');
    expect(page.focus().id).toBe('tab-nest');
  });

  it('asks before a new run replaces an open one, and before giving up', async () => {
    save(inRun(FAMILY, [], { week: 4 }));
    const page = await mountPage();
    await page.press('[data-new]');
    // It has no points yet and no heir, so there is nothing more to lose.
    expect(page.text('[role="dialog"] p')).toBe('Your open run in week 4 ends then.');
    await page.press('[role="dialog"] .btn-primary');
    expect(page.state().week).toBe(4);
    await page.press('#tab-orders');
    await page.press('.give-up');
    expect(page.question()).toContain("Its points won't count");
    await answer(page, true);
    expect(page.focus().id).toBe('hatchery-end');
    expect(savedRun()!.state.phase).toBe('end');
  });

  it('finishes on the closing day, where only the orders are left', async () => {
    const page = await inWeek(inRun(FAMILY, [], { week: 13, phase: 'closing', points: 950 }));
    expect(page.one('[role="tablist"]')).toBeNull();
    expect(page.one('pv-hatchery-nest')).toBeNull();
    await page.press('[data-week]');
    expect(page.text('pv-hatchery-end')).toContain('1 of 3 stars');
    expect(savedMeta()).toMatchObject({ runs: 1, best: 950 });
  });

  it('shows what is ready first on the closing day, and leads on to the end', async () => {
    const orders = [
      order('eevee', ['wish'], { no: 1, kind: 3 }),
      order('pikachu', [], { no: 2 }),
      order('pikachu', ['wish'], { no: 3 }),
    ];
    const brother = { ...SON, id: 11, moves: [] };
    const closing = { week: 13, phase: 'closing' } as const;
    const page = await inWeek(inRun([...FAMILY, SON, brother], orders, closing));
    const shown = () => page.all('[data-order]').map(({ dataset }) => dataset['order']);
    expect(shown()).toEqual(['2', '3', '1']);
    await page.press('[data-deliver="2"]:last-child');
    expect(page.state().delivered[0]!.animal.id).toBe(11);
    expect(page.focus().dataset['deliver']).toBe('3');
    await page.press('[data-deliver="3"]');
    expect(shown()).toEqual(['1']);
    expect(page.focus()).toBe(page.one('[data-week]'));
  });

  it('asks before the end when something ready was not handed over', async () => {
    const closing = { week: 13, phase: 'closing' } as const;
    const page = await inWeek(inRun([...FAMILY, SON], [order('pikachu')], closing));
    // The big button is the one for the order.
    expect(page.one('[data-week]').classList.contains('btn-primary')).toBe(false);
    await page.press('[data-week]');
    expect(page.question()).toContain(
      'The order for Pikachu is ready. Finish without handing it over?',
    );
    await answer(page, false);
    expect(page.state().phase).toBe('closing');
    await page.press('[data-deliver="1"]');
    expect(page.one('[data-week]').classList.contains('btn-primary')).toBe(true);
    await page.press('[data-week]');
    expect(page.question()).toBe('');
    expect(page.state()).toMatchObject({ phase: 'end', closed: true, missed: 0 });
  });

  it('says what is missing without the internet, and goes on once it is back', async () => {
    save(inRun(FAMILY, []));
    stubs.breeding.mockRejectedValueOnce(new Error('offline'));
    const page = await mountPage();
    await page.press('[data-resume]');
    expect(page.text('.notice')).toContain('needs the internet once');
    await page.press('.notice .btn-primary');
    expect(page.one('.run')).not.toBeNull();
    expect(page.focus().id).toBe('hatchery-week');
  });

  it('lets a run be ended whose Pokémon is gone from the data', async () => {
    const state = inRun(FAMILY, []);
    const lost = { ...animal('pikachu', 'f', [], { id: 9 }), dex: 1025 };
    const page = await inWeek({ ...state, stable: [...FAMILY, lost], nextId: 10 });
    expect(page.text('.notice')).toContain('is not in the game any more');
    await page.press('.notice .btn-primary');
    expect(page.one('pv-hatchery-end')).not.toBeNull();
  });
});
