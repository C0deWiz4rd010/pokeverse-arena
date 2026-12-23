import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../core/api/pokeapi.client';
import { SfxService } from '../../core/audio/sfx.service';
import { DE, DE_PATTERNS } from '../../core/i18n/de.bundle';
import { asName } from '../../core/i18n/i18n-params';
import { Translator } from '../../core/i18n/translator';
import { startMenu } from '../../game/rpg/depths/script';
import { useFieldItem } from '../../game/rpg/inventory';
import { getMap } from '../../game/rpg/maps';
import { makePartyMon } from '../../game/rpg/party';
import { questLog } from '../../game/rpg/quests';
import type { RpgSave } from '../../game/rpg/rpg-types';
import { walkEffects } from '../../game/rpg/step';
import { BattleService } from '../battle/battle.service';
import { RpgService } from './rpg.service';

describe('fixes from the play-through', () => {
  const chain = {
    chain: {
      species: { name: 'golbat', url: '/pokemon-species/42/' },
      evolution_details: [],
      evolves_to: [
        {
          species: { name: 'crobat', url: '/pokemon-species/169/' },
          evolution_details: [{ trigger: { name: 'level-up' }, min_happiness: 160, time_of_day: '' }],
          evolves_to: [],
        },
      ],
    },
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn(), impact: vi.fn() } },
        { provide: BattleService, useValue: {} },
        {
          provide: PokeApiClient,
          useValue: {
            species: () => Promise.resolve({ evolution_chain: { url: '/evolution-chain/1/' } }),
            evolutionChain: () => Promise.resolve(chain),
          },
        },
      ],
    });
  });

  const save = (patch: Partial<RpgSave> = {}): RpgSave => {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    return { ...svc.game()!, ...patch };
  };

  it('forecasts a friendship evolution only when this battle does not already bring it', async () => {
    const svc = TestBed.inject(RpgService);
    const before = { ...makePartyMon('golbat', 42, 30, 80), happiness: 159 };
    const [same] = await svc.trustLines([before], [{ ...before, happiness: 161 }]);
    expect(same!.text).toBe('{0} trusts you completely. It may evolve at its next level.');
    const [grown] = await svc.trustLines([before], [{ ...before, happiness: 161, level: 31 }]);
    expect(grown!.text).toBe('{0} trusts you completely.');
  });

  it('names where the rival is now', () => {
    const hint = (flags: RpgSave['flags'], badges: string[] = []) =>
      questLog(save({ flags, badges })).find((e) => e.quest.id === 'rival')!.hint;
    expect(hint({ starter: true })).toContain('Verdant Town');
    expect(hint({ starter: true, 'beat-rival-1': true })).toContain('No fight is due');
    expect(hint({ starter: true }, ['Hive Badge'])).toContain('Stonehollow square');
    expect(hint({ starter: true }, ['Knuckle Badge'])).toContain('Glimmer Cove');
    expect(hint({ starter: true }, ['Tide Badge'])).toContain('Victory Pass');
  });

  it('leaves typed names alone in hand-built sentences', () => {
    const de = new Translator({ DE, DE_PATTERNS });
    const party = [{ ...makePartyMon('pikachu', 25, 10, 40), nickname: 'Red', currentHp: 5 }];
    const used = useFieldItem(save({ party, bag: { potion: 1 } }), 'potion', 0);
    expect(used.message).toBe(`${asName('Red')} recovered HP!`);
    expect(de.translate(used.message)).toBe('Red hat KP zurückgewonnen!');
    const poisoned = walkEffects(save({ party: [{ ...party[0]!, status: 'poison' }] }), 3).poisoned!;
    expect(de.translate(`${poisoned} is hurt by poison!`)).toBe('Red wird durch Gift verletzt!');
    expect(de.translate("{0}'s Nuzlocke run is over")).toBe('Der Nuzlocke-Lauf von {0} ist vorbei');
  });

  it('does not repeat the speaker inside Ivy’s lines', () => {
    const ivy = getMap('home-town')!.npcs.find((n) => n.id === 'Gardener Ivy')!;
    expect(JSON.stringify(ivy.script)).not.toContain('Ivy: ');
  });

  it('counts the Depths lift apart from building floors', () => {
    const t = vi.fn((key: string) => key);
    startMenu(5, false, t);
    expect(t.mock.calls.map((c) => c[0])).toContain('Depths floor {0}');
  });
});
