/* eslint-disable @typescript-eslint/no-unsafe-call */
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { RecentPokemonService } from '../../core/recent/recent-pokemon.service';
import { CollectionService } from '../../core/collection/collection.service';
import { PokedexService } from '../pokedex/pokedex.service';
import { GERMAN_NAMES_PROVIDER, useGerman } from '../../core/ui/german-names.testing';
import { CommandPaletteComponent } from './command-palette';

const entry = (id: number, name: string, types: PokedexEntry['types'] = []): PokedexEntry => ({
  id,
  name,
  artwork: '',
  types,
  gen: 1,
});

describe('CommandPaletteComponent', () => {
  let fixture: ComponentFixture<CommandPaletteComponent>;
  let router: Router;
  let navigate: ReturnType<typeof vi.spyOn>;
  let navigateByUrl: ReturnType<typeof vi.spyOn>;
  let dex: {
    entries: ReturnType<typeof signal<PokedexEntry[]>>;
    shiny: ReturnType<typeof signal<boolean>>;
    ensureLoaded: ReturnType<typeof vi.fn>;
    toggleShiny: ReturnType<typeof vi.fn>;
  };
  let scrollIntoView: ReturnType<typeof vi.fn>;
  let closed: Mock<() => void>;

  const root = () => fixture.nativeElement as HTMLElement;
  const input = () => root().querySelector<HTMLInputElement>('input')!;
  const items = () => [...root().querySelectorAll<HTMLButtonElement>('.cmd-item')];
  const labels = () => items().map((i) => i.querySelector('.cmd-label')!.textContent!.trim());
  const groupTitles = () =>
    [...root().querySelectorAll('.cmd-group')].map((g) => g.textContent!.trim());
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = async (value: string) => {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    await flush();
  };
  const key = async (k: string) => {
    const ev = new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true });
    input().dispatchEvent(ev);
    await flush();
    return ev;
  };
  const activeLabel = () =>
    root().querySelector('.cmd-item.active .cmd-label')?.textContent?.trim();

  async function open(): Promise<void> {
    fixture.componentRef.setInput('open', true);
    await flush();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
    dex = {
      entries: signal([
        entry(25, 'pikachu', ['electric']),
        entry(26, 'raichu', ['electric']),
        entry(172, 'pichu', ['electric']),
        entry(6, 'charizard', ['fire', 'flying']),
      ]),
      shiny: signal(false),
      ensureLoaded: vi.fn().mockResolvedValue(undefined),
      toggleShiny: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PokedexService, useValue: dex },
        GERMAN_NAMES_PROVIDER,
      ],
    });
    router = TestBed.inject(Router);
    navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    navigateByUrl = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    fixture = TestBed.createComponent(CommandPaletteComponent);
    document.body.appendChild(fixture.nativeElement);
    closed = vi.fn<() => void>();
    fixture.componentInstance.closed.subscribe(() => closed());
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    document.body.innerHTML = '';
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders nothing while closed', () => {
    expect(root().querySelector('.cmd-panel')).toBeNull();
    expect(dex.ensureLoaded).not.toHaveBeenCalled();
  });

  it('opens with pages and actions, warms the dex and focuses the search box', async () => {
    await open();
    expect(root().querySelector('[role="dialog"]')).not.toBeNull();
    expect(dex.ensureLoaded).toHaveBeenCalled();
    expect(groupTitles()).toEqual(['Go to', 'Actions']);
    expect(labels()).toContain('Pokédex');
    expect(labels()).toContain('Fight the Daily Challenge');
    expect(labels()).toContain('Enable shiny sprites');
    expect(activeLabel()).toBe('Home');
    vi.advanceTimersByTime(1);
    expect(document.activeElement).toBe(input());
  });

  it('shows the recently viewed Pokémon first when the query is empty', async () => {
    TestBed.inject(RecentPokemonService).record(25, 'pikachu');
    TestBed.inject(RecentPokemonService).record(6, 'charizard');
    await open();
    expect(groupTitles()[0]).toBe('Recent');
    expect(labels().slice(0, 2)).toEqual(['Charizard', 'Pikachu']);
    expect(items()[0]!.querySelector('.cmd-sprite')).not.toBeNull();

    items()[1]!.click();
    expect(navigate).toHaveBeenCalledWith(['/pokemon', 25]);
  });

  it('filters pages by label and by keyword', async () => {
    await open();
    await type('fight');
    expect(labels()).toEqual([
      'Battle',
      'Rift Hunter',
      'Battle Diary',
      'Fight the Daily Challenge',
    ]);

    await type('arena');
    expect(labels()).toEqual(['Arena']);
    expect(groupTitles()).toEqual(['Go to']);
  });

  it('puts the page with that name before pages that only have the word in their search words', async () => {
    await open();
    // The Odyssey is also found by "pokerogue".
    await type('poker');
    expect(labels()).toEqual(['Dex Poker', 'Odyssey']);
    expect(activeLabel()).toBe('Dex Poker');
    await useGerman();
    await type('poker');
    expect(activeLabel()).toBe('Dex-Poker');
    await key('Enter');
    expect(navigateByUrl).toHaveBeenCalledWith('/poker');
  });

  it('searches Pokémon only from two characters and ranks prefix matches first', async () => {
    await open();
    await type('p');
    expect(groupTitles()).not.toContain('Pokémon');

    await type('pi');
    expect(groupTitles()).toContain('Pokémon');
    expect(labels().slice(-2)).toEqual(['Pikachu', 'Pichu']);

    await type('chu');
    const mons = items().filter((i) => i.querySelector('.cmd-sprite'));
    expect(mons.map((m) => m.querySelector('.cmd-label')!.textContent!.trim())).toEqual([
      'Pikachu',
      'Raichu',
      'Pichu',
    ]);
    expect(mons[0]!.querySelector('.cmd-hint')!.textContent).toContain('#25 · Electric');
  });

  it('finds a Pokémon by dex number and shows multiple types in the hint', async () => {
    await open();
    await type('#6');
    const hit = items().find((i) => i.querySelector('.cmd-sprite'))!;
    expect(hit.querySelector('.cmd-label')!.textContent!.trim()).toBe('Charizard');
    expect(hit.querySelector('.cmd-hint')!.textContent).toContain('Fire / Flying');
  });

  it('lists Stat Showdown as a page and an action', async () => {
    await open();
    await type('showdown');
    expect(labels()).toEqual(['Stat Showdown', 'Play Stat Showdown']);
    items()[0]!.click();
    expect(navigateByUrl).toHaveBeenCalledWith('/showdown');
  });

  it('finds Pokémon by the names the UI displays and marks caught ones', async () => {
    dex.entries.set([...dex.entries(), entry(122, 'mr-mime', ['psychic', 'fairy'])]);
    TestBed.inject(CollectionService).register(122);
    await open();
    await type('Mr. Mime');
    const hit = items().find((i) => i.querySelector('.cmd-sprite'))!;
    expect(hit.querySelector('.cmd-label')!.textContent!.trim()).toBe('Mr Mime');
    expect(hit.querySelector('.cmd-hint')!.textContent).toContain('✓');
  });

  it('shows the empty state when nothing matches', async () => {
    await open();
    await type('zzzzzz');
    expect(items()).toHaveLength(0);
    expect(root().querySelector('.cmd-empty')?.textContent).toContain('No matches');
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('arrow keys walk the list, wrap around, and keep aria-activedescendant in sync', async () => {
    await open();
    expect(activeLabel()).toBe('Home');
    const down = await key('ArrowDown');
    expect(down.defaultPrevented).toBe(true);
    expect(activeLabel()).toBe('Pokédex');
    expect(input().getAttribute('aria-activedescendant')).toBe('cmd-opt-1');
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });

    await key('ArrowUp');
    await key('ArrowUp'); // wraps to the last entry
    expect(root().querySelector('.cmd-item.active')).toBe(items()[items().length - 1]);
    await key('ArrowDown'); // and back to the first
    expect(activeLabel()).toBe('Home');
  });

  it('arrow keys do nothing on an empty result list', async () => {
    await open();
    await type('zzzzzz');
    await key('ArrowDown');
    await key('Enter');
    expect(navigate).not.toHaveBeenCalled();
    expect(navigateByUrl).not.toHaveBeenCalled();
    expect(closed).not.toHaveBeenCalled();
  });

  it('Enter runs the highlighted page, closes the palette', async () => {
    await open();
    await key('ArrowDown');
    await key('Enter');
    expect(navigateByUrl).toHaveBeenCalledWith('/pokedex');
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('clicking a Pokémon hit opens its detail page', async () => {
    await open();
    await type('char');
    items()
      .find((i) => i.textContent?.includes('Charizard'))!
      .click();
    expect(navigate).toHaveBeenCalledWith(['/pokemon', 6]);
    expect(closed).toHaveBeenCalled();
  });

  it('hovering moves the highlight', async () => {
    await open();
    items()[3]!.dispatchEvent(new Event('pointermove'));
    await flush();
    expect(root().querySelector('.cmd-item.active')).toBe(items()[3]);
  });

  it('Escape closes and typing resets the selection to the top', async () => {
    await open();
    await key('ArrowDown');
    await type('b');
    expect(root().querySelector('.cmd-item.active')).toBe(items()[0]);
    const esc = await key('Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(closed).toHaveBeenCalled();
  });

  it('clicking the backdrop closes, clicking inside the panel does not', async () => {
    await open();
    root().querySelector<HTMLElement>('.cmd-panel')!.click();
    expect(closed).not.toHaveBeenCalled();
    root().querySelector<HTMLElement>('.cmd-backdrop')!.click();
    expect(closed).toHaveBeenCalledTimes(1);
  });

  it('resets the query every time it is reopened', async () => {
    await open();
    await type('arena');
    fixture.componentRef.setInput('open', false);
    await flush();
    await open();
    expect(input().value).toBe('');
    expect(items().length).toBeGreaterThan(5);
  });

  describe('actions', () => {
    const run = async (label: string) => {
      await open();
      await type(label);
      items()
        .find((i) => i.textContent?.includes(label))!
        .click();
    };

    it('daily challenge', async () => {
      await run('Daily Challenge');
      expect(navigate).toHaveBeenCalledWith(['/battle'], { queryParams: { daily: '1' } });
    });

    it('random Pokémon', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0);
      await run('Surprise me');
      expect(navigate).toHaveBeenCalledWith(['/pokemon', 1]);
    });

    it("today's lab special and random fusion", async () => {
      await run("Splice today's Lab Special");
      const [, extras] = navigate.mock.calls[0]!;
      expect(navigate.mock.calls[0]![0]).toEqual(['/fusion']);
      expect(extras.queryParams.head).toBeGreaterThan(0);
      expect(extras.queryParams.body).toBeGreaterThan(0);

      navigate.mockClear();
      fixture.componentRef.setInput('open', false);
      await flush();
      vi.spyOn(Math, 'random').mockReturnValue(0.5);
      await run('Fuse two random');
      expect(navigate).toHaveBeenCalledWith(['/fusion'], {
        queryParams: { head: 513, body: 513 },
      });
    });

    it('shiny toggle label follows the dex state', async () => {
      await run('Enable shiny sprites');
      expect(dex.toggleShiny).toHaveBeenCalled();

      fixture.componentRef.setInput('open', false);
      await flush();
      dex.shiny.set(true);
      await open();
      await type('shiny');
      expect(labels()).toEqual(['Disable shiny sprites']);
    });

    it('favourites', async () => {
      await run('Show my favorites');
      expect(navigate).toHaveBeenCalledWith(['/pokedex'], { queryParams: { fav: '1' } });
    });
  });
  it('finds the settings page by what can be changed there, in both languages', async () => {
    vi.useRealTimers();
    await open();
    const english = ['language', 'music', 'colour', 'color', 'theme'];
    const help = ['battle help', 'hints', 'explain', 'tutorial'];
    for (const query of [...english, ...help, 'Speed', 'Coach', 'cry', 'cries', 'backup']) {
      await type(query);
      expect(labels(), query).toContain('Settings');
    }
    await useGerman();
    const german = ['Sprache', 'Musik', 'Ton', 'Lautst', 'Farbe', 'Vibration', 'Tasten'];
    const hilfe = ['Kampfhilfe', 'Tipps', 'Hilfe', 'erklären'];
    for (const query of [
      ...german,
      ...hilfe,
      'Tempo',
      'Geschwindigkeit',
      'Coach',
      'Rufe',
      'Backup',
    ]) {
      await type(query);
      expect(labels(), query).toContain('Einstellungen');
    }
    localStorage.clear();
  });
  it('finds the Coin Shop by what it sells, in both languages', async () => {
    vi.useRealTimers();
    await open();
    for (const query of ['colours', 'frame', 'card frames', 'background']) {
      await type(query);
      expect(labels(), query).toContain('Coin Shop');
    }
    await useGerman();
    for (const query of ['Farben', 'Rahmen', 'Kartenrahmen', 'Hintergrund', 'Hintergründe']) {
      await type(query);
      expect(labels(), query).toContain('Münzladen');
    }
    localStorage.clear();
  });
  it('finds the Play page by the week pass and its stamps, in both languages', async () => {
    vi.useRealTimers();
    await open();
    for (const query of ['week pass', 'stamp', 'My stamps']) {
      await type(query);
      expect(labels(), query).toContain('Play');
    }
    await useGerman();
    for (const query of ['Wochenpass', 'Stempel', 'Meine Stempel']) {
      await type(query);
      expect(labels(), query).toContain('Spielen');
    }
    localStorage.clear();
  });
  it('leads to the settings page, not the profile, for everything about the save', async () => {
    vi.useRealTimers();
    await open();
    await type('save');
    expect(labels()[0]).toBe('Settings');
    const words = ['capsule', 'capsules', 'copy', 'copies', 'safety copy', 'restore'];
    for (const query of ['save', 'export', 'import', 'reset', ...words]) {
      await type(query);
      expect(labels(), query).toContain('Settings');
      expect(labels(), query).not.toContain('Trainer Profile');
    }
    await useGerman();
    await type('Spielstand');
    expect(labels()[0]).toBe('Einstellungen');
    const german = ['Kapsel', 'Kapseln', 'Kopie', 'Kopien', 'Sicherheitskopie', 'zurückholen'];
    for (const query of ['Spielstand', 'Sicherung', 'exportieren', 'zurücksetzen', ...german]) {
      await type(query);
      expect(labels(), query).toContain('Einstellungen');
      expect(labels(), query).not.toContain('Trainerprofil');
    }
    localStorage.clear();
  });
  it('finds Pokémon by German and English name in the German UI', async () => {
    vi.useRealTimers();
    await useGerman();
    await open();
    for (const query of ['glurak', 'charizard']) {
      await type(query);
      const hit = items().find((i) => i.querySelector('.cmd-sprite'))!;
      expect(hit.querySelector('.cmd-label')!.textContent!.trim()).toBe('Glurak');
      expect(hit.querySelector('.cmd-hint')!.textContent).toContain('Feuer / Flug');
    }
    localStorage.clear();
  });
});
