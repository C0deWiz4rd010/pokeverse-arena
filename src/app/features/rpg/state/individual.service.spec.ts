import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { makePartyMon } from '../../../game/rpg/party';
import { BattleService } from '../../battle/battle.service';
import { RpgService } from '../rpg.service';
import { IndividualService } from './individual.service';

const move = (name: string, power = 40) => ({
  name,
  power,
  accuracy: 100,
  pp: 25,
  priority: 0,
  type: { name: 'normal' },
  damage_class: { name: power ? 'physical' : 'status' },
  effect_entries: [{ short_effect: 'Has a $effect_chance% chance.', language: { name: 'en' } }],
  effect_chance: 10,
  flavor_text_entries: [{ flavor_text: 'Ein\nTreffer.', language: { name: 'de' } }],
  stat_changes: [],
  meta: null,
});

describe('IndividualService', () => {
  let online: boolean;
  let complete: boolean;

  beforeEach(() => {
    localStorage.clear();
    online = true;
    complete = true;
    const get = <T>(value: T) => (online ? Promise.resolve(value) : Promise.reject(new Error('offline')));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: PokeApiClient,
          useValue: {
            pokemon: () => get({ abilities: [{ ability: { name: 'blaze' }, slot: 1, is_hidden: false }] }),
            move: (name: string) => get(move(name)),
          },
        },
        {
          provide: BattleService,
          useValue: { levelMoveset: vi.fn(() => Promise.resolve({ moves: [{ name: 'scratch' }], complete })) },
        },
      ],
    });
  });

  function setup() {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    const mon = { ...makePartyMon('charmander', 4, 10, 30), uid: 'a' };
    svc.game.set({ ...svc.game()!, party: [mon], flags: { starter: true }, money: 500 });
    return { svc, individuals: TestBed.inject(IndividualService) };
  }

  it('fills an old Pokémon once it can be resolved, and never stores half a set', async () => {
    const { individuals } = setup();
    online = false;
    const offline = await individuals.ensure('a');
    expect(offline?.nature).toBeTruthy();
    expect(offline?.moves).toBeUndefined();

    online = true;
    complete = false;
    expect((await individuals.ensure('a'))?.moves).toBeUndefined();
    complete = true;
    const full = await individuals.ensure('a');
    expect(full).toMatchObject({ moves: ['scratch'], ability: 'blaze', nature: offline!.nature });
  });

  it('queues a fifth move and replaces only what the player chose', async () => {
    const { svc, individuals } = setup();
    const four = { ...individuals.find('a')!, moves: ['a', 'b', 'c', 'd'], pp: [1, 2, 3, 4] };
    const offer = (await individuals.moveInfo('ember'))!;
    expect(offer.effectEn).toBe('Has a 10% chance.');
    expect(offer.effectDe).toBe('Ein Treffer.');
    const r = individuals.learnFree(four, [offer]);
    expect(r.learned).toEqual([]);
    svc.game.set({ ...svc.game()!, party: [four] });
    individuals.enqueue(r.pending);
    expect(individuals.queue()).toEqual([{ uid: 'a', move: 'ember' }]);
    individuals.answer(1, offer);
    expect(individuals.find('a')).toMatchObject({ moves: ['a', 'ember', 'c', 'd'], pp: [1, 25, 3, 4] });
    expect(individuals.queue()).toEqual([]);
  });

  it('charges the reminder fee only when the move was learned', async () => {
    const { svc, individuals } = setup();
    await individuals.ensure('a');
    const offer = (await individuals.moveInfo('ember'))!;
    expect(individuals.remember('a', offer, [])).toBe(true);
    expect(svc.money()).toBe(300);
    expect(individuals.remember('a', offer, [])).toBe(false);
    expect(svc.money()).toBe(300);
  });
});
