import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../core/i18n/i18n.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ModesStore } from '../../core/modes/modes.store';
import { solution } from '../../game/modes/daybook/page.testing';
import type { DaybookState } from '../../game/modes/daybook/types';
import { DaybookComponent } from './daybook';
import { loaders } from './daybook.testing';
import { DaybookService } from './daybook.service';

describe('DaybookComponent', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-23T12:00:00Z'));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('x'))),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { queryParamMap: convertToParamMap({}) } },
        },
        ...loaders().providers,
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  const mount = async () => {
    const fixture = TestBed.createComponent(DaybookComponent);
    document.body.appendChild(fixture.nativeElement);
    const el: HTMLElement = fixture.nativeElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    await settle();
    const button = (text: string) =>
      [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(text));
    const press = async (text: string) => {
      button(text)!.click();
      await settle();
    };
    const book = fixture.debugElement.injector.get(DaybookService);
    const live = () => el.querySelector('[aria-live]')!.textContent!.trim();
    return { fixture, el, settle, button, press, book, live };
  };
  const answer = (state: DaybookState) =>
    loaders()
      .traits()
      .then((t) => t[state.dossier.answer - 1]!.name);

  it('starts the page, keeps the answer out of it and moves focus to the puzzle', async () => {
    const { el, press, book } = await mount();
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    await press("Start today's page");
    const file = el.querySelector('.file')!;
    expect(file.getAttribute('lang')).toBe('en');
    expect(el.querySelector('.redacted, .file')).not.toBeNull();
    expect(el.textContent!.toLowerCase()).not.toContain(await answer(book.state()!));
    expect(document.activeElement?.tagName).toBe('H2');
    el.remove();
  });

  it('takes a hint by the H key and names it aloud', async () => {
    const { el, press, settle, book, live } = await mount();
    await press("Start today's page");
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', cancelable: true }));
    await settle();
    expect(book.state()!.dossier.hints).toBe(1);
    expect(el.querySelectorAll('.hints li')).toHaveLength(1);
    expect(live()).toMatch(/^Hint 1: /);
    el.remove();
  });

  it('gives feedback for a wrong guess and announces the tries left', async () => {
    const { el, press, settle, book, live } = await mount();
    await press("Start today's page");
    const wrong = book.state()!.dossier.answer === 1 ? 4 : 1;
    await book.dispatch({ t: 'guess', id: wrong });
    await settle();
    expect(el.querySelector('.feedback')!.textContent).toMatch(/Target/);
    expect(live()).toContain('Tries left: 7.');
    el.remove();
  });

  it('asks before giving up, then focuses the next button', async () => {
    const { el, press, settle, book } = await mount();
    await press("Start today's page");
    await press('Give up');
    expect(book.state()!.screen).toBe('solve');
    TestBed.inject(ConfirmService).answer(true);
    await settle();
    expect(book.state()!.screen).toBe('solved');
    expect(el.querySelector('.stamp')!.textContent).toContain('0 of 100 points');
    expect(document.activeElement?.textContent).toContain('Next puzzle');
    el.remove();
  });

  it('opens and closes the rules of the puzzle on screen', async () => {
    const { el, press, button } = await mount();
    await press("Start today's page");
    const rules = () => el.querySelector<HTMLElement>('#daybook-rules')!;
    expect(rules().hidden).toBe(true);
    await press('Rules');
    expect(rules().hidden).toBe(false);
    expect(button('Rules')!.getAttribute('aria-expanded')).toBe('true');
    el.remove();
  });

  it('shows the filled page with coins, share and links, and lists it in the archive', async () => {
    const { el, press, settle, book } = await mount();
    await press("Start today's page");
    while (book.state()!.screen !== 'result') {
      for (const action of solution(book.state()!)) await book.dispatch(action);
      await book.dispatch({ t: 'next' });
    }
    await settle();
    const result = el.querySelector('pv-daybook-result')!;
    expect(result.textContent).toContain('400 of 400');
    expect(result.textContent).toContain('+60 coins');
    expect(result.querySelectorAll('.card')).toHaveLength(4);
    expect(
      result.querySelector('a[href="/pokemon/' + book.state()!.cry.answer + '"]'),
    ).not.toBeNull();
    expect(TestBed.inject(ModesStore).coins()).toBe(60);
    await press('Archive');
    const day = el.querySelector<HTMLElement>('.day.filled')!;
    expect(day.getAttribute('aria-label')).toContain('400 of 400 points, 3 of 3 stars');
    expect(day.tabIndex).toBe(0);
    await press('Daybook');
    expect(el.textContent).toContain('See your result');
    expect(el.textContent).toContain('New in 12 h 0 min');
    el.remove();
  });

  it('does not charge for a silhouette whose picture cannot be loaded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new Error('offline'))),
    );
    const { el, press, book } = await mount();
    await press("Start today's page");
    while (el.querySelector('.hint-btn')!.textContent!.includes('Next hint'))
      await press('Next hint');
    const hints = book.state()!.dossier.hints;
    await press('Try again');
    expect(book.state()!.dossier.hints).toBe(hints);
    expect(el.querySelector('.hints img')).toBeNull();
    el.remove();
  });

  it('keeps the file in the language it was opened in and says so', async () => {
    const { el, press, settle } = await mount();
    await press("Start today's page");
    await TestBed.inject(I18nService).set('de');
    await settle();
    await settle();
    expect(el.querySelector('.file')!.getAttribute('lang')).toBe('en');
    expect(el.querySelector('.lang-note')!.textContent).toContain('Diese Akte bleibt auf Englisch');
    el.remove();
  });
  it('gives up only the puzzle the question was asked about', async () => {
    const { el, press, settle, book } = await mount();
    await press("Start today's page");
    await press('Give up');
    // Meanwhile the page moves on, as it does when another tab is adopted.
    for (const action of solution(book.state()!)) await book.dispatch(action);
    await book.dispatch({ t: 'next' });
    TestBed.inject(ConfirmService).answer(true);
    await settle();
    expect(book.state()!.step).toBe(1);
    expect(book.state()!.screen).toBe('solve');
    el.remove();
  });

  it('does not charge for a silhouette whose picture is still loading', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const { el, press, book } = await mount();
    await press("Start today's page");
    const button = () => el.querySelector<HTMLButtonElement>('.hint-btn')!;
    while (button().textContent!.includes('Next hint')) await press('Next hint');
    const hints = book.state()!.dossier.hints;
    expect(button().getAttribute('aria-disabled')).toBe('true');
    await press('Loading…');
    expect(book.state()!.dossier.hints).toBe(hints);
    el.remove();
  });

  it('moves to the search field when the last hint is taken by keyboard', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:art');
    URL.revokeObjectURL = vi.fn();
    const { el, settle } = await mount();
    el.querySelector<HTMLButtonElement>('.btn-primary')!.click();
    await settle();
    for (let i = 0; i < 9 && el.querySelector('.hint-btn'); i++) {
      const button = el.querySelector<HTMLButtonElement>('.hint-btn')!;
      button.focus();
      button.click();
      await settle();
    }
    expect(el.querySelector('.hint-btn')).toBeNull();
    expect(document.activeElement?.getAttribute('role')).toBe('combobox');
    el.remove();
  });
});
