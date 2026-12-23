import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORM_INDEX_LOADER, type FormSpecies } from '../../core/api/form-index';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { shippedTeamData } from '../../core/api/team-data.testing';
import { TRAIT_INDEX_LOADER } from '../../core/api/trait-index';
import { CacheService } from '../../core/cache/cache.service';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderComponent } from './team-builder';
import { TeamBuilderService } from './team-builder.service';
import { HeavyAssetPolicy } from '../../core/update/heavy-assets';
import { german } from '../../../testing/german';

const res = (name: string) => ({ name, url: '' });

interface Mon {
  id: number;
  name: string;
  types: string[];
  speed: number;
}
const MONS: Mon[] = [
  { id: 6, name: 'charizard', types: ['fire', 'flying'], speed: 100 },
  { id: 25, name: 'pikachu', types: ['electric'], speed: 90 },
  { id: 143, name: 'snorlax', types: ['normal'], speed: 30 },
  { id: 9, name: 'blastoise', types: ['water'], speed: 78 },
  { id: 10034, name: 'charizard-mega-x', types: ['fire', 'dragon'], speed: 100 },
];

const FORMS = [
  { forms: [{ id: 10034, slug: 'charizard-mega-x', en: 'Mega Charizard X', de: 'Mega-Glurak X' }] },
] as unknown as FormSpecies[];

function dto(m: Mon): PokemonDto {
  const stats = {
    hp: 80,
    attack: 80,
    defense: 80,
    'special-attack': 80,
    'special-defense': 80,
    speed: m.speed,
  };
  return {
    id: m.id,
    name: m.name,
    height: 1,
    weight: 1,
    base_experience: 1,
    order: m.id,
    is_default: true,
    sprites: { front_default: null, front_shiny: null, back_default: null, back_shiny: null },
    types: m.types.map((t, i) => ({ slot: i + 1, type: res(t) })),
    abilities: [
      { slot: 1, is_hidden: false, ability: res('ability-one') },
      { slot: 2, is_hidden: false, ability: res('ability-two') },
    ],
    stats: Object.entries(stats).map(([k, v]) => ({ base_stat: v, effort: 0, stat: res(k) })),
    moves: ['tackle', 'growl', 'scratch', 'ember', 'flamethrower'].map((n) => ({
      move: res(n),
      version_group_details: [
        { level_learned_at: 1, move_learn_method: res('level-up'), version_group: res('x') },
      ],
    })),
    species: res(m.name),
  };
}

function setup() {
  const api = {
    pokemon: vi.fn((k: string | number) => {
      const m = MONS.find((x) => x.id === Number(k) || x.name === k);
      return m ? Promise.resolve(dto(m)) : Promise.reject(new Error('404'));
    }),
    get: vi.fn(() => Promise.resolve({ pokemon: [], pokemon_species: [] })),
  };
  const dex = {
    ensureLoaded: vi.fn(() => Promise.resolve()),
    names: vi.fn(() => MONS.map((m) => m.name)),
  };
  const cache = {
    loadState: vi.fn(() => Promise.resolve(undefined)),
    saveState: vi.fn(() => Promise.resolve(true)),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: PokeApiClient, useValue: api },
      { provide: PokedexService, useValue: dex },
      { provide: CacheService, useValue: cache },
      { provide: TEAM_DATA_LOADER, useValue: () => Promise.resolve(shippedTeamData()) },
      { provide: FORM_INDEX_LOADER, useValue: () => Promise.resolve(FORMS) },
      { provide: TRAIT_INDEX_LOADER, useValue: () => Promise.resolve([]) },
      provideRouter([]),
    ],
  });
  const fixture = TestBed.createComponent(TeamBuilderComponent);
  const store = TestBed.inject(TeamBuilderService);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const q = (sel: string) => el.querySelector<HTMLElement>(sel);
  const qa = (sel: string) => Array.from(el.querySelectorAll<HTMLElement>(sel));
  const flush = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  const add = async (value: string) => {
    type(q('form.add input')! as HTMLInputElement, value);
    q('form.add')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(store.adding()).toBe(false));
    await flush();
  };
  const button = (label: string) =>
    qa('button, label.btn').find((b) => b.textContent!.trim().includes(label))!;
  return { fixture, el, store, api, dex, cache, q, qa, flush, type, add, button };
}

describe('TeamBuilderComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    // Spec files share one environment: a failed test must not leak its global stubs.
    vi.unstubAllGlobals();
  });

  it('starts empty with the pokédex names as suggestions', () => {
    const { q, qa, dex } = setup();
    expect(dex.ensureLoaded).toHaveBeenCalled();
    expect(q('pv-state')).not.toBeNull();
    expect(q('.count')?.textContent).toBe('0 / 6');
    expect(qa('#dex-names option').map((o) => o.getAttribute('value'))).toEqual(
      MONS.map((m) => m.name),
    );
    expect(q('.roster')).toBeNull();
    // Import works on an empty roster (fresh device, after Clear); export/clear need a team.
    expect(q('.toolbar')?.textContent).toContain('Import file');
    expect(q('.toolbar')?.textContent).toContain('Paste team');
    expect(q('.toolbar')?.textContent).not.toContain('Export JSON');
    expect(q('.toolbar')?.textContent).not.toContain('Clear');
  });

  it('imports a team into an empty roster with the keyboard-reachable buttons', async () => {
    const { q, button, fixture, type, store } = setup();
    const fileBtn = button('Import file') as HTMLButtonElement;
    expect(fileBtn.tagName).toBe('BUTTON');
    const input = q('input[type=file]') as HTMLInputElement;
    expect(input.hasAttribute('hidden')).toBe(false);
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    fileBtn.click();
    expect(click).toHaveBeenCalled();
    button('Paste team').click();
    fixture.detectChanges();
    type(q('.import textarea') as HTMLTextAreaElement, 'Pikachu\nLevel: 20\n- Tackle');
    button('Show preview').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(button('Add to my team')?.getAttribute('aria-disabled')).toBeNull();
    });
    expect(store.team()).toHaveLength(0);
    button('Add to my team').click();
    await vi.waitFor(() => expect(store.team()).toHaveLength(1));
    expect(store.team()[0]).toMatchObject({ name: 'pikachu', level: 20, moves: ['tackle'] });
  });

  it('offers form names on first use of the field and adds the form', async () => {
    const { q, qa, add, flush, api } = setup();
    expect(qa('#dex-names option')).toHaveLength(MONS.length);
    q('form.add input')!.dispatchEvent(new Event('focus'));
    await flush();
    expect(qa('#dex-names option').at(-1)?.getAttribute('value')).toBe('Mega Charizard X');
    await add('mega charizard x');
    expect(api.pokemon).toHaveBeenCalledWith('charizard-mega-x');
    const card = q('.member')!.textContent!;
    expect(card).toContain('No Mega Stone');
    // "ability-one" is nothing the battle engine knows.
    expect(card).toContain('This ability has no effect');
  });

  it('links each member to the damage calculator', async () => {
    const { qa, add } = setup();
    await add('pikachu');
    await add('snorlax');
    expect(qa('pv-member-extras a').map((a) => a.getAttribute('href'))).toEqual([
      '/damage-calc?slot=0',
      '/damage-calc?slot=1',
    ]);
  });

  it('says so when no ability is known', async () => {
    const { q, qa, api, add } = setup();
    api.pokemon.mockResolvedValueOnce({ ...dto(MONS[1]!), abilities: [] });
    await add('pikachu');
    expect(qa('.m-config select')).toHaveLength(1);
    expect(q('.m-config')!.textContent).toContain('No ability known yet');
  });

  it('opens the Squad Doctor on request and keeps the focus there', async () => {
    const { q, add, button, fixture, el } = setup();
    document.body.append(el);
    await add('pikachu');
    expect(q('pv-squad-doctor')).toBeNull();
    button('Ask the Squad Doctor').click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(q('.doctor-box'));
    expect(button('Ask the Squad Doctor')).toBeUndefined();
    // Back from a suggestion's page opens this address: the doctor must be there again.
    expect(TestBed.inject(Location).path()).toBe('?doctor=1');
    el.remove();
  });

  it('shows the Arena squad marker, reorders and offers an undo after removing', async () => {
    const { q, qa, store, add, fixture } = setup();
    await add('pikachu');
    await add('snorlax');
    expect(qa('.squad-tag')).toHaveLength(2);
    expect(q('.squad-hint')).not.toBeNull();
    const down = qa('.member')[0]!.querySelectorAll<HTMLButtonElement>('.order')[1]!;
    down.click();
    fixture.detectChanges();
    expect(store.team().map((m) => m.name)).toEqual(['snorlax', 'pikachu']);
    const show = vi.spyOn(TestBed.inject(ToastService), 'show');
    q('.remove')!.click();
    fixture.detectChanges();
    expect(store.team().map((m) => m.name)).toEqual(['pikachu']);
    const toast = show.mock.calls[0]![0];
    expect(toast.action?.label).toBe('Undo');
    toast.action!.run();
    expect(store.team().map((m) => m.name)).toEqual(['snorlax', 'pikachu']);
  });

  it('filters and labels the move picker', async () => {
    const { q, qa, add, fixture } = setup();
    await add('pikachu');
    const details = q('details.m-moves') as HTMLDetailsElement;
    details.open = true;
    details.dispatchEvent(new Event('toggle'));
    fixture.detectChanges();
    const search = q('.move-search input') as HTMLInputElement;
    search.value = 'flame';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    const names = qa('.move-grid .mv .mv-name').map((n) => n.textContent!.trim());
    // chosen moves stay on top, the match follows
    expect(names).toContain('Flamethrower');
    expect(names).not.toContain('Ember');
    const flame = qa('.move-grid .mv').find((b) => b.textContent!.includes('Flamethrower'))!;
    expect(flame.getAttribute('aria-pressed')).toBe('false');
    expect(flame.querySelector('.mv-learn')?.textContent?.trim()).toBe('Lv 1');
  });

  it('adds a Pokémon via the form and clears the field on success', async () => {
    const { q, qa, add } = setup();
    await add('Charizard');
    expect(qa('.member')).toHaveLength(1);
    expect(q('.species')?.textContent).toBe('Charizard · #6');
    expect(q('.count')?.textContent).toBe('1 / 6');
    expect((q('form.add input') as HTMLInputElement).value).toBe('');
    expect(q('pv-state')).toBeNull();
    expect(qa('.m-types pv-type-badge')).toHaveLength(2);
  });

  it('keeps the text and shows an error when the Pokémon is unknown', async () => {
    const { q, add } = setup();
    await add('missingno');
    expect(q('.err')?.textContent).toContain('missingno');
    expect((q('form.add input') as HTMLInputElement).value).toBe('missingno');
    expect(q('.roster')).toBeNull();
  });

  it('ignores a blank submit', async () => {
    const { q, api, type, fixture } = setup();
    type(q('form.add input') as HTMLInputElement, '   ');
    q('form.add')!.dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
    expect(api.pokemon).not.toHaveBeenCalled();
  });

  it('disables input at six members', async () => {
    const { q, store, add, flush } = setup();
    await add('pikachu');
    for (let i = 0; i < 5; i++) await store.add('pikachu');
    await flush();
    expect(store.full()).toBe(true);
    expect((q('form.add input') as HTMLInputElement).disabled).toBe(true);
    expect((q('form.add button') as HTMLButtonElement).disabled).toBe(true);
    expect(q('.count')?.classList.contains('full')).toBe(true);
  });

  it('edits nickname, level, nature and ability through the store', async () => {
    const { q, el, store, add, type, fixture } = setup();
    await add('pikachu');
    type(q('input.nick') as HTMLInputElement, 'Sparky');
    type(q('input[type=range]') as HTMLInputElement, '75');
    const selects = Array.from(
      document.createElement('div').querySelectorAll('select'),
    ) as HTMLSelectElement[];
    expect(selects).toHaveLength(0);
    const nature = el.querySelectorAll('.m-config select')[0] as HTMLSelectElement;
    nature.value = 'Adamant';
    nature.dispatchEvent(new Event('change', { bubbles: true }));
    const ability = el.querySelectorAll('.m-config select')[1] as HTMLSelectElement;
    ability.value = 'ability-two';
    ability.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(store.team()[0]).toMatchObject({
      nickname: 'Sparky',
      level: 75,
      natureName: 'Adamant',
      ability: 'ability-two',
    });
    expect(q('.field strong')?.textContent).toBe('75');
    expect(q('.tier-list .t-name')?.textContent).toBe('Sparky');
    // Adamant: +Atk -SpA arrows
    expect(q('.stat-row.up .nat.up')).not.toBeNull();
    expect(q('.stat-row.down .nat.down')).not.toBeNull();
  });

  it('toggles moves and limits to four', async () => {
    const { q, qa, store, add, fixture } = setup();
    await add('pikachu');
    expect(store.team()[0]!.moves).toHaveLength(4);
    expect(q('.m-count')?.textContent).toBe('4/4');
    const byName = (n: string) =>
      qa('.move-grid .mv').find((b) => b.querySelector('.mv-name')!.textContent!.trim() === n)!;
    const flame = byName('Flamethrower') as HTMLButtonElement;
    expect(flame.disabled).toBe(true);
    const tackle = byName('Tackle');
    expect(tackle.classList.contains('on')).toBe(true);
    expect(tackle.getAttribute('aria-pressed')).toBe('true');
    tackle.click();
    fixture.detectChanges();
    expect(store.team()[0]!.moves).not.toContain('tackle');
    expect(q('.m-count')?.textContent).toBe('3/4');
    expect(flame.disabled).toBe(false);
  });

  it('removes a member and returns to the empty state', async () => {
    const { q, add, fixture } = setup();
    await add('pikachu');
    q('.remove')!.click();
    fixture.detectChanges();
    expect(q('pv-state')).not.toBeNull();
    expect(q('.member')).toBeNull();
    // Undo stays one click away.
    expect(q('.toolbar')?.textContent).toContain('Undo');
  });

  it('shows team averages, speed tier and analysis', async () => {
    const { q, qa, add } = setup();
    await add('charizard');
    await add('snorlax');
    expect(qa('.avg-row')).toHaveLength(6);
    const tier = qa('.tier-list li .t-name').map((n) => n.textContent);
    expect(tier).toEqual(['Charizard', 'Snorlax']); // faster first
    // fire/flying + normal -> rock weakness shared by charizard (4x), fighting by snorlax
    const weak = qa('.weak-list li .wt').map((w) => w.textContent!.trim().toLowerCase());
    expect(weak).toContain('rock');
    expect(weak).toContain('fighting');
    expect(q('.rating')?.getAttribute('data-grade')).toMatch(/^[SABCDF]/);
    expect(q('.rating-verdict')?.textContent!.length).toBeGreaterThan(0);
    expect(q('.coverage .cov.covered')).not.toBeNull();
  });

  it('counts the rating score up to its target', async () => {
    // jsdom's rAF timestamps are not on the performance.now() timebase; drive frames ourselves.
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) =>
      setTimeout(() => cb(performance.now() + 1000), 0),
    );
    const { q, store, add, fixture } = setup();
    await add('charizard');
    const target = store.rating().score;
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(q('.g-score')?.textContent).toBe(String(target));
    });
    expect(target).toBeGreaterThan(0);
    vi.unstubAllGlobals();
  });

  describe('discovery', () => {
    it('sets type and generation filters and rolls random Pokémon', async () => {
      const { q, el, store, button, flush } = setup();
      const [typeSel, genSel] = Array.from(
        el.querySelectorAll('.filters select'),
      ) as HTMLSelectElement[];
      typeSel!.value = 'fire';
      typeSel!.dispatchEvent(new Event('change', { bubbles: true }));
      genSel!.value = '3';
      genSel!.dispatchEvent(new Event('change', { bubbles: true }));
      expect(store.filterType()).toBe('fire');
      expect(store.filterGen()).toBe(3);
      typeSel!.value = '';
      typeSel!.dispatchEvent(new Event('change', { bubbles: true }));
      genSel!.value = '';
      genSel!.dispatchEvent(new Event('change', { bubbles: true }));
      expect(store.filterType()).toBeNull();
      expect(store.filterGen()).toBeNull();

      button('Random').click();
      await vi.waitFor(() => expect(store.team()).toHaveLength(1));
      await flush();
      button('Fill team').click();
      await vi.waitFor(() => expect(store.team()).toHaveLength(MONS.length));
      await flush();
      expect(q('.roster')).not.toBeNull();
      expect(new Set(store.team().map((m) => m.name)).size).toBe(MONS.length);
    });
  });

  describe('import / export', () => {
    it('exports the team as a JSON download', async () => {
      const { add, button } = setup();
      await add('pikachu');
      const create = vi.fn(() => 'blob:fake');
      const revoke = vi.fn();
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }),
      );
      let download = '';
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
        this: HTMLAnchorElement,
      ) {
        download = this.download;
      });
      vi.useFakeTimers();
      button('Export JSON').click();
      expect(download).toBe('pokeverse-team.json');
      expect(create).toHaveBeenCalledTimes(1);
      // Not revoked synchronously: some browsers would abort the download.
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(5000);
      expect(revoke).toHaveBeenCalledWith('blob:fake');
      vi.useRealTimers();
      const blob = (create.mock.calls[0] as unknown as [Blob])[0];
      expect(blob.type).toBe('application/json');
      expect(JSON.parse(await blob.text()).team[0].id).toBe(25);
      vi.unstubAllGlobals();
    });

    it('copies to the clipboard and shows a confirmation', async () => {
      const { add, button, q, fixture, store } = setup();
      await add('pikachu');
      const writeText = vi.fn(() => Promise.resolve());
      vi.stubGlobal(
        'navigator',
        Object.assign(Object.create(navigator), { clipboard: { writeText } }),
      );
      button('Copy').click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(button('Copied')).toBeDefined();
      });
      expect(writeText).toHaveBeenCalledWith(store.exportJson());
      expect(q('.toolbar')?.textContent).toContain('Copied');
      vi.unstubAllGlobals();
    });

    it('swallows a blocked clipboard', async () => {
      const { add, button, q } = setup();
      await add('pikachu');
      vi.stubGlobal(
        'navigator',
        Object.assign(Object.create(navigator), {
          clipboard: { writeText: () => Promise.reject(new Error('denied')) },
        }),
      );
      button('Copy').click();
      await Promise.resolve();
      await Promise.resolve();
      expect(q('.toolbar')?.textContent).not.toContain('Copied');
      vi.unstubAllGlobals();
    });

    it('replaces the team only after preview and confirmation, then closes the panel', async () => {
      const { add, button, q, qa, fixture, type, store } = setup();
      await add('pikachu');
      expect(q('.import')).toBeNull();
      button('Paste team').click();
      fixture.detectChanges();
      type(
        q('.import textarea') as HTMLTextAreaElement,
        JSON.stringify({
          team: [
            { id: 6, nickname: 'Zard', level: 30 },
            { id: 143, level: 12 },
          ],
        }),
      );
      button('Show preview').click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(button('Replace my team')?.getAttribute('aria-disabled')).toBeNull();
      });
      button('Replace my team').click();
      expect(store.team().map((m) => m.name)).toEqual(['pikachu']);
      TestBed.inject(ConfirmService).answer(true);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(q('.import')).toBeNull();
      });
      expect(qa('.member')).toHaveLength(2);
      expect((q('input.nick') as HTMLInputElement).value).toBe('Zard');
      TestBed.inject(ToastService).toasts().at(-1)!.action!.run();
      expect(store.team().map((m) => m.name)).toEqual(['pikachu']);
    });

    it('keeps the panel open and shows an error for a text without a team', async () => {
      const { add, button, q, fixture, type } = setup();
      await add('pikachu');
      button('Paste team').click();
      fixture.detectChanges();
      type(q('.import textarea') as HTMLTextAreaElement, '{ not json');
      button('Show preview').click();
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(q('.import [role=alert]')).not.toBeNull();
      });
      expect((q('.import textarea') as HTMLTextAreaElement).value).toBe('{ not json');
    });

    it('opens a chosen file in the panel and refuses a huge one unread', async () => {
      const { add, q, store, fixture, button } = setup();
      await add('pikachu');
      const input = q('input[type=file]') as HTMLInputElement;
      const choose = (files: File[]) => {
        Object.defineProperty(input, 'files', { value: files, configurable: true });
        input.dispatchEvent(new Event('change', { bubbles: true }));
        fixture.detectChanges();
      };
      choose([]);
      expect(q('.import')).toBeNull();

      const huge = new File(['x'.repeat(200_001)], 'huge.json');
      const read = vi.spyOn(huge, 'text');
      choose([huge]);
      await fixture.whenStable();
      fixture.detectChanges();
      expect(q('.import [role=alert]')?.textContent).toContain('too big');
      expect(read).not.toHaveBeenCalled();
      // reset, so the same file can be chosen again
      expect(input.value).toBe('');

      choose([new File([JSON.stringify({ team: [{ id: 9, level: 20 }] })], 'team.json')]);
      await vi.waitFor(() => {
        fixture.detectChanges();
        expect(button('Add to my team')?.getAttribute('aria-disabled')).toBeNull();
      });
      button('Add to my team').click();
      await vi.waitFor(() =>
        expect(store.team().map((m) => m.name)).toEqual(['pikachu', 'blastoise']),
      );
    });

    it('asks before clearing the whole team and can undo it', async () => {
      const { add, button, q, fixture, store } = setup();
      await add('pikachu');
      const confirm = TestBed.inject(ConfirmService);
      button('Clear').click();
      expect(confirm.current()?.danger).toBe(true);
      confirm.answer(false);
      await fixture.whenStable();
      expect(store.team()).toHaveLength(1);

      button('Clear').click();
      confirm.answer(true);
      await vi.waitFor(() => expect(store.team()).toHaveLength(0));
      fixture.detectChanges();
      expect(q('pv-state')).not.toBeNull();
      button('Undo').click();
      fixture.detectChanges();
      expect(store.team()).toHaveLength(1);
    });

    it('shows saved members that cannot be loaded, with retry and remove', async () => {
      localStorage.setItem(
        'pv:team-builder:roster',
        JSON.stringify({ v: 1, data: [{ id: 25 }, { id: 133, nickname: 'Fluff' }] }),
      );
      const { store, api, flush, q, qa } = setup();
      api.pokemon.mockRejectedValue(new Error('offline'));
      await store.ready;
      await flush();
      expect(q('.pending')).not.toBeNull();
      expect(qa('.pending-list li')).toHaveLength(2);
      expect(q('.count')!.textContent).toContain('2 / 6');
      qa('.pending .icon-btn')[0]!.click();
      await flush();
      expect(qa('.pending-list li')).toHaveLength(1);
    });
  });
});

describe('TeamBuilderComponent in German', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('adds by German name, shows it, and names the remove button after the member', async () => {
    const ctx = setup();
    await german();
    await ctx.add('Glurak');
    expect(ctx.api.pokemon).toHaveBeenCalledWith('charizard');
    expect(ctx.q('.species')?.textContent).toBe('Glurak · #6');
    expect(ctx.q('.m-art img')?.getAttribute('alt')).toBe('Glurak');
    expect(ctx.q('button.remove')?.getAttribute('aria-label')).toContain('Glurak');
    expect(ctx.q('#dex-names option')?.getAttribute('value')).toBe('Glurak');
  });

  it('shows German move names and finds them by either name', async () => {
    const ctx = setup();
    await german();
    await ctx.add('Glurak');
    const shown = () => ctx.qa('.move-grid .mv-name').map((n) => n.textContent!.trim());
    expect(shown()).toContain('Flammenwurf');
    const search = ctx.q('.move-search input') as HTMLInputElement;
    ctx.type(search, 'flammen');
    expect(shown()).toEqual(['Flammenwurf']);
    ctx.type(search, 'flamethrower');
    expect(shown()).toEqual(['Flammenwurf']);
  });

  it('loads no animated sprite when the policy forbids it', async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: HeavyAssetPolicy, useValue: { animatedSprites: () => false } }],
    });
    const ctx = setup();
    await ctx.add('charizard');
    ctx.q('article.member')!.dispatchEvent(new Event('pointerenter'));
    await ctx.flush();
    expect(ctx.q('.m-art .anim')).toBeNull();
  });
});
