import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { TEAM_DATA_LOADER } from '../../core/api/team-data';
import { shippedTeamData } from '../../core/api/team-data.testing';
import type { PokemonDto } from '../../core/dto/pokeapi.dto';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { decodeTeam, encodeTeam } from '../../game/team/team-code';
import type { TeamSet } from '../../game/team/team-set';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { TeamPreviewPageComponent } from './team-preview-page';
import { TeamShareComponent } from './team-share';

const data = shippedTeamData();
const res = (name: string) => ({ name, url: '' });
const KNOWN: Record<number, [string, string, string]> = {
  6: ['charizard', 'fire', 'blaze'],
  9: ['blastoise', 'water', 'torrent'],
  25: ['pikachu', 'electric', 'static'],
};
const MOVES = ['tackle', 'growl', 'flamethrower', 'surf', 'thunderbolt'];

function dto(key: number | string): PokemonDto {
  const [id, [name, type, ability]] = Object.entries(KNOWN).find(
    ([k, [slug]]) => k === String(key) || slug === key,
  )!;
  return {
    id: Number(id),
    name,
    sprites: {},
    types: [{ slot: 1, type: res(type) }],
    abilities: [{ slot: 1, is_hidden: false, ability: res(ability) }],
    stats: [],
    moves: MOVES.map((m) => ({ move: res(m), version_group_details: [] })),
  } as unknown as PokemonDto;
}

const set = (id: number, over: Partial<TeamSet> = {}): TeamSet => ({
  id,
  nickname: '',
  ability: '',
  moves: ['tackle'],
  level: 50,
  natureName: 'Hardy',
  ...over,
});
const codeOf = (...sets: TeamSet[]) => encodeTeam(sets, data).code;

async function setup(url: string, own: TeamSet[] = [], load = () => Promise.resolve(data)) {
  const pokemon = vi.fn((k: number | string) => Promise.resolve(dto(k)));
  const move = vi.fn(() => Promise.reject(new Error('404')));
  TestBed.configureTestingModule({
    providers: [
      { provide: PokeApiClient, useValue: { pokemon, move } },
      { provide: PokedexService, useValue: { ensureLoaded: vi.fn(), names: () => [] } },
      { provide: TEAM_DATA_LOADER, useValue: load },
      provideRouter(
        [
          { path: 'team', component: TeamShareComponent },
          { path: 'team/:code', component: TeamPreviewPageComponent },
          { path: 'team-builder', children: [] },
        ],
        withComponentInputBinding(),
      ),
    ],
  });
  const store = TestBed.inject(TeamBuilderService);
  await store.replaceStored(own);
  const harness = await RouterTestingHarness.create(url);
  const el = () => harness.routeNativeElement!;
  const button = (label: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent!.includes(label));
  /** Until the moves have been compared and the buttons work. */
  const checked = () =>
    vi.waitFor(() => {
      harness.detectChanges();
      expect(el().querySelector('.grade')).not.toBeNull();
    });
  return { harness, store, el, button, checked, pokemon };
}

beforeEach(() => {
  localStorage.clear();
  TestBed.resetTestingModule();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a shared team link', () => {
  it('shows the team with notes and adds it only when asked', async () => {
    const code = codeOf(
      set(6, { nickname: 'Zard', level: 30, ability: 'torrent', moves: ['flamethrower', 'fly'] }),
    );
    const { store, el, button, checked } = await setup(`/team/${code}`);
    await checked();
    const text = el().textContent!;
    expect(text).toContain('Zard');
    expect(text).toContain('(Charizard)');
    expect(text).toContain('Lv 30');
    expect(text).toContain('Not taken over (2)');
    expect(text).toContain('Zard cannot learn “Fly”');
    expect(text).toContain('Zard cannot have the ability “Torrent”');
    expect(button('Replace my team')).toBeUndefined();
    expect(store.team()).toEqual([]);
    button('Add to my team')!.click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/team-builder'));
    expect(store.team()).toMatchObject([
      { name: 'charizard', nickname: 'Zard', level: 30, moves: ['flamethrower'] },
    ]);
  });

  it('asks before replacing and offers an undo', async () => {
    const { store, button, checked } = await setup(`/team/${codeOf(set(9))}`, [set(25)]);
    await checked();
    const confirm = TestBed.inject(ConfirmService);
    button('Replace my team')!.click();
    expect(confirm.current()?.danger).toBe(true);
    confirm.answer(false);
    await Promise.resolve();
    expect(store.team().map((m) => m.name)).toEqual(['pikachu']);
    button('Replace my team')!.click();
    confirm.answer(true);
    await vi.waitFor(() => expect(store.team().map((m) => m.name)).toEqual(['blastoise']));
    await vi.waitFor(() => expect(TestBed.inject(ToastService).toasts()).toHaveLength(1));
    TestBed.inject(ToastService).toasts()[0]!.action!.run();
    expect(store.team().map((m) => m.name)).toEqual(['pikachu']);
  });

  it('says how many fit, and adds nothing twice', async () => {
    const own = Array.from({ length: 5 }, (_, i) => set(25, { level: 10 + i }));
    const { harness, el, button, checked, store } = await setup(
      `/team/${codeOf(set(6), set(9))}`,
      own,
    );
    await checked();
    expect(el().textContent).toContain('Only 1 of 2 fit into your team.');
    await harness.navigateByUrl(`/team/${codeOf(own[0]!)}`);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el().textContent).toContain('Already in your team');
    });
    await checked();
    const add = button('Add to my team')!;
    expect(add.getAttribute('aria-disabled')).toBe('true');
    add.click();
    await Promise.resolve();
    expect(store.team()).toHaveLength(5);
  });

  it('explains a damaged link and asks the network nothing', async () => {
    const { harness, el, pokemon } = await setup('/team/<b>..%2Fx');
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(el().textContent).toContain('damaged or incomplete');
    });
    expect(el().querySelector('a[href="/team-builder"]')).not.toBeNull();
    expect(pokemon).not.toHaveBeenCalled();
  });

  it('offers another try when the name lists are missing', async () => {
    let online = false;
    const load = () => (online ? Promise.resolve(data) : Promise.reject(new Error('offline')));
    const { harness, el, button, checked } = await setup(`/team/${codeOf(set(6))}`, [], load);
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(button('Try again')).toBeDefined();
    });
    online = true;
    button('Try again')!.click();
    await checked();
    expect(el().textContent).toContain('Charizard');
  });
});

describe('the share page', () => {
  it('offers link, QR code and text of the own team', async () => {
    const own = [set(6, { nickname: 'Zard', ability: 'blaze' }), set(25)];
    const { harness, el, button } = await setup('/team', own);
    await harness.fixture.whenStable();
    harness.detectChanges();
    const link = el().querySelector<HTMLInputElement>('#team-link')!.value;
    const decoded = decodeTeam(link.split('#/team/')[1]!, data);
    expect(decoded.ok && decoded.team).toMatchObject([{ id: 6, nickname: 'Zard' }, { id: 25 }]);
    expect(el().querySelector('svg.qr path[d]')).not.toBeNull();
    expect(el().querySelector('pv-team-crest img')?.getAttribute('alt')).toBe(
      'Team crest: Fire and Electric',
    );
    expect(el().querySelector<HTMLTextAreaElement>('#team-text')!.value).toContain(
      'Zard (Charizard)',
    );
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { clipboard: { writeText } }),
    );
    button('Copy link')!.click();
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(link));
  });

  it('still takes a team in when the own one is empty', async () => {
    const { harness, el } = await setup('/team');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(el().textContent).toContain('Your team is empty');
    expect(el().querySelector('#team-link')).toBeNull();
    expect(el().querySelector('#team-import-text')).not.toBeNull();
  });
});
