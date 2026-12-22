import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SPECIES_NAMES_DE_LOADER, SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { makePartyMon } from '../../game/rpg/party';
import { OwPartyHudComponent } from './overworld/party-hud';
import { RpgService } from './rpg.service';
import { FieldMenuComponent } from './ui/field-menu';
import { StarterComponent } from './ui/starter';

/** German species names in the Adventure's own views and messages. */
describe('Adventure species names', () => {
  let svc: RpgService;
  let i18n: I18nService;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: SPECIES_NAMES_DE_LOADER,
          useValue: () => Promise.resolve({ de: ['Glurak'], slugs: ['charizard'], moves: {}, abilities: {} }),
        },
      ],
    });
    svc = TestBed.inject(RpgService);
    i18n = TestBed.inject(I18nService);
    await i18n.set('de');
    await TestBed.inject(SpeciesNamesService).load();
    svc.newGame('Red', 1);
    svc.game.set({ ...svc.game()!, party: [makePartyMon('charizard', 6, 20, 80)] });
  });

  afterEach(() => i18n.set('en'));

  async function render<T>(component: new () => T): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(component);
    fixture.detectChanges();
    await TestBed.inject(ApplicationRef).whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('names the party in the HUD and follows a language switch', async () => {
    const el = await render(OwPartyHudComponent);
    expect(el.querySelector('.ph-name')!.textContent).toBe('Glurak');
    expect(el.querySelector('.party-hud')!.getAttribute('role')).toBe('group');
    await i18n.set('en');
    TestBed.tick();
    expect(svc.party()[0]!.species).toBe('charizard');
  });

  it('labels the starter cards with the species name', async () => {
    const el = await render(StarterComponent);
    expect([...el.querySelectorAll('img')].map((i) => i.alt)).toContain('Bulbasaur');
  });

  it('keeps a translated species name from turning into a nickname', async () => {
    const el = await render(FieldMenuComponent);
    const rename = () =>
      [...el.querySelectorAll<HTMLButtonElement>('.mon-actions button')].find((b) =>
        b.textContent!.includes('Umbenennen'),
      )!;
    rename().click();
    TestBed.tick();
    expect(el.querySelector<HTMLInputElement>('.mon-rename input')!.value).toBe('Glurak');
    el.querySelector<HTMLButtonElement>('.mon-rename button')!.click();
    expect(svc.party()[0]!.nickname).toBeUndefined();
  });

  it('shows the catch combo with the German name', () => {
    svc.game.set({ ...svc.game()!, combo: { species: 'charizard', count: 3 } });
    expect(svc.comboHud()).toBe('3× Glurak');
  });

  it('counts the fallen of an ended Nuzlocke run in singular', async () => {
    await i18n.set('en');
    const show = vi.spyOn(TestBed.inject(ToastService), 'show');
    svc.game.set({
      ...svc.game()!,
      nuzlocke: { usedEncounters: [], fallen: [{ species: 'pidgey', dexId: 16, level: 3 }] },
    });
    svc.nuzlockeGameOver();
    expect(show.mock.calls[0]![0].text).toMatch(/^1 partner fell /);
  });
});
