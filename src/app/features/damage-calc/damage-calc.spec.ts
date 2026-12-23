import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { BattlerFactory } from '../../core/battle/battler-factory';
import type { MoveDto, PokemonDto } from '../../core/dto/pokeapi.dto';
import type { BattleMove, Battler } from '../../game/engine/battle-types';
import { PokedexService } from '../pokedex/pokedex.service';
import { TeamBuilderService } from '../team-builder/team-builder.service';
import { DamageCalcComponent } from './damage-calc';

const tackle: BattleMove = {
  name: 'tackle',
  type: 'normal',
  power: 40,
  accuracy: 100,
  damageClass: 'physical',
};

const NAMES = ['', 'bulbasaur', 'ivysaur'];

const dto = (id: number): PokemonDto =>
  ({
    id,
    name: NAMES[id],
    abilities: [{ slot: 1, is_hidden: false, ability: { name: 'overgrow', url: '' } }],
    stats: ['hp', 'attack', 'defense', 'special-attack', 'special-defense', 'speed'].map((n) => ({
      base_stat: 60,
      effort: 0,
      stat: { name: n, url: '' },
    })),
    moves: [{ move: { name: 'growl', url: '' }, version_group_details: [] }],
  }) as unknown as PokemonDto;

const battlerOf = (d: PokemonDto): Battler => ({
  id: d.id,
  name: d.name,
  level: 50,
  types: ['grass'],
  stats: {
    hp: 135,
    attack: 80,
    defense: 80,
    'special-attack': 80,
    'special-defense': 80,
    speed: 80,
  },
  moves: [tackle],
});

async function setup(query: Record<string, string>, offline = false, moves = [tackle]) {
  const params = new BehaviorSubject(convertToParamMap(query));
  const api = {
    pokemon: vi.fn((id: number | string) =>
      offline ? Promise.reject(new Error('offline')) : Promise.resolve(dto(Number(id))),
    ),
    move: vi.fn(() =>
      Promise.resolve({
        name: 'growl',
        type: { name: 'normal' },
        damage_class: { name: 'status' },
        power: null,
        accuracy: 100,
      } as unknown as MoveDto),
    ),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: ActivatedRoute,
        useValue: { queryParamMap: params, snapshot: { queryParamMap: params.value } },
      },
      { provide: PokeApiClient, useValue: api },
      {
        provide: BattlerFactory,
        useValue: {
          buildBattlerFromDto: (d: PokemonDto) => Promise.resolve({ ...battlerOf(d), moves }),
        },
      },
      {
        provide: PokedexService,
        useValue: { names: () => [], ensureLoaded: () => Promise.resolve() },
      },
      {
        provide: TeamBuilderService,
        useValue: { ready: Promise.resolve(), stored: () => [], team: () => [] },
      },
    ],
  });
  const address = vi.spyOn(TestBed.inject(Location), 'replaceState');
  const fixture = TestBed.createComponent(DamageCalcComponent);
  const el = fixture.nativeElement as HTMLElement;
  await fixture.whenStable();
  return { fixture, el, api, address, params };
}

const sentence = (el: HTMLElement) => el.querySelector('.sentence')!.textContent!.trim();

describe('DamageCalcComponent', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('asks for a pair without a query', async () => {
    const { el, api } = await setup({});
    expect(el.textContent).toContain('Choose an attacker, a target and a move.');
    expect(api.pokemon).not.toHaveBeenCalled();
  });

  it('fills both sides from the query and keeps it in the address', async () => {
    const { el, address } = await setup({ a: '1', d: '2' });
    expect(sentence(el)).toContain('Tackle');
    expect(el.querySelector('.damage')!.textContent).toMatch(/\d+–\d+ damage/);
    const url = address.mock.lastCall![0];
    expect(url).toContain('a=1&d=2&m=tackle');
  });

  it('takes a learnable move from the query', async () => {
    const { el } = await setup({ a: '1', d: '2', m: 'growl' });
    expect(sentence(el)).toBe('Growl does no damage.');
    expect(el.querySelector('.damage')).toBeNull();
  });

  it('ignores a hostile query', async () => {
    const { api } = await setup({ a: '../1', d: '99999', slot: '9', m: '<b>' });
    expect(api.pokemon).not.toHaveBeenCalled();
  });

  it('offers to try again when a Pokémon cannot be loaded', async () => {
    const { el, api, fixture } = await setup({ a: '1' }, true);
    document.body.append(el);
    const retry = [...el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Try again'),
    )!;
    api.pokemon.mockImplementation((id) => Promise.resolve(dto(Number(id))));
    retry.click();
    await fixture.whenStable();
    expect(el.querySelector('.who .name')!.textContent).toContain('Bulbasaur');
    // the button is gone, the focus is not
    expect(document.activeElement).toBe(el.querySelector('#calc-attacker-title'));
    el.remove();
  });

  it('keeps the focus on the choice when a move is loaded again', async () => {
    const { el, api, fixture } = await setup({ a: '1', d: '2' });
    document.body.append(el);
    const select = [...el.querySelectorAll('select')].find((s) => s.value === 'tackle')!;
    api.move.mockRejectedValueOnce(new Error('offline'));
    select.value = 'growl';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const again = [...el.querySelectorAll('button')].find((b) =>
      b.textContent!.includes('Try again'),
    )!;
    again.focus();
    again.click();
    await fixture.whenStable();
    expect(sentence(el)).toBe('Growl does no damage.');
    expect(document.activeElement).toBe(select);
    el.remove();
  });

  it('shows another link that is opened on the page', async () => {
    const { el, fixture, params, address } = await setup({ a: '1', d: '2' });
    const crit = [...el.querySelectorAll<HTMLInputElement>('.conditions .check input')].at(-1)!;
    crit.click();
    await fixture.whenStable();
    params.next(convertToParamMap({ a: '2', d: '1' }));
    await fixture.whenStable();
    expect(el.querySelector('.who .name')!.textContent).toContain('Ivysaur');
    expect(crit.checked).toBe(false);
    // the menu entry of the page itself changes nothing
    params.next(convertToParamMap({}));
    await fixture.whenStable();
    expect(el.querySelector('.who .name')!.textContent).toContain('Ivysaur');
    expect(address.mock.lastCall![0]).toContain('a=2&d=1&m=tackle');
  });

  it('never says "always" of a move that can miss', async () => {
    const sure = await setup({ a: '1', d: '2' }, false, [{ ...tackle, power: 250 }]);
    expect(sentence(sure.el)).toContain('always');
    TestBed.resetTestingModule();
    const fissure = { ...tackle, name: 'fissure', accuracy: 30, ohko: true };
    const { el } = await setup({ a: '1', d: '2' }, false, [fissure]);
    expect(sentence(el)).toBe('Ivysaur faints after one use of Fissure, if it hits.');
    expect(el.querySelector('.result')!.textContent).toContain('Misses are not counted.');
    TestBed.resetTestingModule();
    const shaky = { ...tackle, power: 110, accuracy: 70 };
    const weak = await setup({ a: '1', d: '2' }, false, [shaky]);
    expect(sentence(weak.el)).not.toMatch(/always/);
  });
});
