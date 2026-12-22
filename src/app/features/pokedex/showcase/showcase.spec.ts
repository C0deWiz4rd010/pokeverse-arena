import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CryService } from '../../../core/audio/cry.service';
import { PokedexDetailService, type QuickDetail } from '../pokedex-detail.service';
import { ShowcaseComponent } from './showcase';
import { GERMAN_NAMES_PROVIDER, useGerman } from '../../../core/ui/german-names.testing';

function detail(id: number, name: string): QuickDetail {
  return {
    id,
    name,
    types: ['normal'],
    heightM: 1,
    weightKg: 1,
    baseExperience: 1,
    stats: {
      hp: 1,
      attack: 1,
      defense: 1,
      'special-attack': 1,
      'special-defense': 1,
      speed: 1,
    },
    baseStatTotal: 6,
    abilities: [],
    moves: [],
    sprites: { default: '', shiny: '', animatedFront: null, animatedBack: null },
    cry: null,
    speciesId: id,
    genus: '',
    flavor: '',
    genusDe: '',
    flavorDe: '',
  } as QuickDetail;
}

interface Deferred {
  resolve: (d: QuickDetail) => void;
  reject: (e: Error) => void;
}

function setup() {
  const pending = new Map<number, Deferred>();
  const load = vi.fn(
    (id: number) =>
      new Promise<QuickDetail>((resolve, reject) => pending.set(id, { resolve, reject })),
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: PokedexDetailService,
        useValue: { load, loadChain: () => Promise.resolve([]) },
      },
      { provide: CryService, useValue: { play: vi.fn(), playing: () => null } },
      GERMAN_NAMES_PROVIDER,
    ],
  });
  vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(ShowcaseComponent);
  fixture.componentRef.setInput('id', '25');
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, pending, load };
}

describe('ShowcaseComponent', () => {
  beforeEach(() => {
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('ignores a late answer for a Pokémon the trainer already moved past', async () => {
    const { fixture, el, pending } = setup();
    el.querySelector<HTMLButtonElement>('.nav.next')!.click();
    fixture.detectChanges();
    pending.get(26)!.resolve(detail(26, 'raichu'));
    await fixture.whenStable();
    pending.get(25)!.resolve(detail(25, 'pikachu')); // stale
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.name')?.textContent).toBe('Raichu');
  });

  it('shows an error with a retry instead of "Summoning…" forever', async () => {
    const { fixture, el, pending, load } = setup();
    pending.get(25)!.reject(new Error('offline'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(el.querySelector('[role="alert"]')).not.toBeNull();
    });
    el.querySelector<HTMLButtonElement>('[role="alert"] button')!.click();
    fixture.detectChanges();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('ignores arrows with a modifier or key repeat', () => {
    const { fixture, el } = setup();
    const press = (init: KeyboardEventInit) => {
      document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
      fixture.detectChanges();
    };
    press({ key: 'ArrowRight', altKey: true });
    press({ key: 'ArrowRight', repeat: true });
    expect((el.querySelector('.jump input') as HTMLInputElement).value).toBe('25');
    press({ key: 'ArrowRight' });
    expect((el.querySelector('.jump input') as HTMLInputElement).value).toBe('26');
  });
  it('shows the German name in the German UI', async () => {
    const { fixture, el, pending } = setup();
    await useGerman();
    pending.get(25)!.resolve(detail(25, 'charizard'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('.name')?.textContent).toBe('Glurak');
    localStorage.removeItem('pv:locale');
  });
});
