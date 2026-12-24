import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { GERMAN_NAMES_PROVIDER, useGerman } from '../../core/ui/german-names.testing';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { PokemonCardComponent, type QuickviewRequest } from './pokemon-card';

const ENTRY: PokedexEntry = {
  id: 6,
  name: 'charizard',
  artwork: 'https://example.test/6.png',
  types: ['fire', 'flying'],
  gen: 1,
};

async function setup(inputs: Record<string, unknown> = {}, entry: PokedexEntry = ENTRY) {
  TestBed.configureTestingModule({ providers: [provideRouter([])] });
  const fixture = TestBed.createComponent(PokemonCardComponent);
  fixture.componentRef.setInput('entry', entry);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  fixture.detectChanges();
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, card: el.querySelector<HTMLElement>('.card')! };
}

describe('PokemonCardComponent', () => {
  it('renders id, name, types and links to the detail page', async () => {
    const { el, card } = await setup();
    expect(el.querySelector('.num')?.textContent).toBe('#006');
    expect(el.querySelector('.name')?.textContent).toBe('Charizard');
    expect(el.querySelectorAll('pv-type-badge')).toHaveLength(2);
    expect(card.getAttribute('data-id')).toBe('6');
    expect(el.querySelector('a.card-link')?.getAttribute('href')).toBe('/pokemon/6');
    expect(el.querySelector<HTMLImageElement>('img.still')?.getAttribute('src')).toBe(
      ENTRY.artwork,
    );
  });

  it('omits the type row for un-enriched entries', async () => {
    const { el } = await setup({}, { ...ENTRY, types: [], gen: 0 });
    expect(el.querySelector('.types')).toBeNull();
  });

  it('loads the first row at once and the rest only near the viewport', async () => {
    let report: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: IntersectionObserverCallback) {
          report = callback;
        }
        observe = () => undefined;
        disconnect = () => undefined;
      },
    );
    const img = (root: HTMLElement) => root.querySelector('img.still')!;

    const first = await setup({ index: 0 });
    expect(img(first.el).getAttribute('src')).toBe(ENTRY.artwork);
    expect(img(first.el).getAttribute('loading')).toBe('eager');
    expect(img(first.el).getAttribute('fetchpriority')).toBe('high');

    TestBed.resetTestingModule();
    const later = await setup({ index: 20 });
    expect(img(later.el).getAttribute('src')).toBeNull();
    expect(img(later.el).getAttribute('fetchpriority')).toBe('low');
    const entry = (isIntersecting: boolean) =>
      [{ isIntersecting }] as unknown as IntersectionObserverEntry[];
    const observer = {} as IntersectionObserver;
    report(entry(false), observer);
    later.fixture.detectChanges();
    expect(img(later.el).getAttribute('src')).toBeNull();
    report(entry(true), observer);
    later.fixture.detectChanges();
    expect(img(later.el).getAttribute('src')).toBe(ENTRY.artwork);
    vi.unstubAllGlobals();
  });

  it('switches to the shiny artwork', async () => {
    const { el } = await setup({ shiny: true });
    expect(el.querySelector('img.still')?.getAttribute('src')).toContain(
      'official-artwork/shiny/6.png',
    );
  });

  it('uses the small sprite in the list layout (no 475 px artwork for 64 px rows)', async () => {
    const { el, card } = await setup({ shiny: true, layout: 'list', favorite: true });
    const src = el.querySelector('img.still')?.getAttribute('src') ?? '';
    expect(src).toMatch(/\/pokemon\/shiny\/6\.png$/);
    expect(src).not.toContain('official-artwork');
    expect(card.classList.contains('shiny')).toBe(true);
    expect(card.classList.contains('list')).toBe(true);
    expect(card.classList.contains('fav')).toBe(true);
    expect(el.querySelector('.fav-btn')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the caught badge only when caught', async () => {
    expect((await setup({ caught: false })).el.querySelector('.dot.caught')).toBeNull();
    TestBed.resetTestingModule();
    expect((await setup({ caught: true })).el.querySelector('.dot.caught')).not.toBeNull();
  });

  it('shows the research stars as a named chip, with a crown when all are earned', async () => {
    expect((await setup()).el.querySelector('.stars')).toBeNull();
    TestBed.resetTestingModule();
    const some = (await setup({ stars: 3 })).el.querySelector('.stars')!;
    expect(some.textContent?.trim()).toBe('★ 3');
    expect(some.getAttribute('aria-label')).toBe('3 of 5 stars');
    expect(some.querySelector('pv-icon')).toBeNull();
    TestBed.resetTestingModule();
    expect((await setup({ stars: 5 })).el.querySelector('.stars pv-icon')).not.toBeNull();
  });

  it('emits favourite, compare and quickview without navigating', async () => {
    const { fixture, el } = await setup();
    const cmp = fixture.componentInstance;
    const favs: number[] = [];
    const cmps: number[] = [];
    const qvs: QuickviewRequest[] = [];
    cmp.favoriteToggle.subscribe((v) => favs.push(v));
    cmp.compareToggle.subscribe((v) => cmps.push(v));
    cmp.quickview.subscribe((v) => qvs.push(v));

    const click = (sel: string) => {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
      el.querySelector(sel)!.dispatchEvent(ev);
    };
    click('.fav-btn');
    click('.compare-btn');
    click('.info');
    expect(favs).toEqual([6]);
    expect(cmps).toEqual([6]);
    expect(qvs).toHaveLength(1);
    expect(qvs[0]!.entry).toBe(ENTRY);
    expect(qvs[0]!.rect).toBeDefined();
  });

  it('reflects the compare state on the button', async () => {
    const { el } = await setup({ inCompare: true });
    expect(el.querySelector('.compare-btn')?.classList.contains('on')).toBe(true);
  });

  it('removes the skeleton once the image has loaded', async () => {
    const { fixture, el } = await setup();
    expect(el.querySelector('.skeleton')).not.toBeNull();
    el.querySelector('img.still')!.dispatchEvent(new Event('load'));
    fixture.detectChanges();
    expect(el.querySelector('.skeleton')).toBeNull();
    expect(el.querySelector('.card')?.classList.contains('loaded')).toBe(true);
  });

  it('falls back to the CDN artwork when the image errors', async () => {
    const { fixture, el } = await setup();
    const img = el.querySelector<HTMLImageElement>('img.still')!;
    img.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(img.src).toContain('/other/official-artwork/6.png');
    expect(el.querySelector('.skeleton')).toBeNull();
  });

  it('shows an animated sprite on hover and drops it if it fails', async () => {
    const { fixture, el, card } = await setup();
    expect(el.querySelector('img.anim')).toBeNull();
    card.dispatchEvent(new Event('pointerenter'));
    fixture.detectChanges();
    const anim = el.querySelector('img.anim');
    expect(anim?.getAttribute('src')).toContain('/other/showdown/6.gif');
    anim!.dispatchEvent(new Event('error'));
    fixture.detectChanges();
    expect(el.querySelector('img.anim')).toBeNull();
    card.dispatchEvent(new Event('pointerleave'));
    fixture.detectChanges();
    expect(card.classList.contains('hover')).toBe(false);
  });

  it('tilts towards the pointer and resets on leave', async () => {
    const { fixture, card } = await setup();
    card.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 100, height: 100, right: 100, bottom: 100 }) as DOMRect;
    card.dispatchEvent(new PointerEvent('pointermove', { clientX: 90, clientY: 10 }));
    expect(card.style.getPropertyValue('--mx')).toBe('90%');
    expect(card.style.getPropertyValue('--my')).toBe('10%');
    // Tilt via CSS variables only — no inline transform, no signal writes per move.
    expect(card.style.getPropertyValue('--ry')).toBe('4.80deg');
    expect(card.style.getPropertyValue('--rx')).toBe('4.80deg');
    expect(card.style.transform).toBe('');
    card.dispatchEvent(new Event('pointerleave'));
    fixture.detectChanges();
    expect(card.style.getPropertyValue('--rx')).toBe('0deg');
    expect(card.style.getPropertyValue('--ry')).toBe('0deg');
  });

  it('labels the caught marker for every mode', async () => {
    const { el } = await setup({ caught: true });
    expect(el.querySelector('.dot.caught')?.getAttribute('aria-label')).toBe('Caught');
  });

  it('derives the type colour variables', async () => {
    const { card } = await setup();
    expect(card.style.getPropertyValue('--t1')).toContain('fire');
    expect(card.style.getPropertyValue('--t2')).toContain('flying');
  });
  it('keeps the actions outside the link and names them after the Pokémon', async () => {
    const { el } = await setup({ inCompare: true });
    const link = el.querySelector('a.card-link')!;
    expect(link.querySelector('button')).toBeNull();
    const labels = [...el.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(labels).toEqual([
      'Toggle favorite: Charizard',
      'Quick view: Charizard',
      'Add Charizard to compare',
    ]);
    expect(el.querySelector('.compare-btn')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('keeps the still sprite when animated sprites are not allowed', async () => {
    TestBed.overrideProvider(HeavyAssetPolicy, { useValue: { animatedSprites: () => false } });
    const { fixture, el, card } = await setup();
    card.dispatchEvent(new Event('pointerenter'));
    fixture.detectChanges();
    expect(el.querySelector('img.anim')).toBeNull();
    expect(el.querySelector('.art')?.classList.contains('animating')).toBe(false);
  });

  it('shows the German name in the German UI', async () => {
    TestBed.configureTestingModule({ providers: [GERMAN_NAMES_PROVIDER] });
    const { fixture, el, card } = await setup();
    await useGerman();
    fixture.componentRef.setInput('index', 1);
    fixture.detectChanges();
    expect(el.querySelector('.name')?.textContent).toBe('Glurak');
    expect(el.querySelector('.fav-btn')?.getAttribute('aria-label')).toContain('Glurak');
    expect(card.querySelector('a')?.getAttribute('href')).toBe('/pokemon/6');
    localStorage.removeItem('pv:locale');
  });
});
