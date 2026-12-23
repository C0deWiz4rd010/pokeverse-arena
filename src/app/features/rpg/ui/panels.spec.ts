import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PokeApiClient } from '../../../core/api/pokeapi.client';
import { SfxService } from '../../../core/audio/sfx.service';
import { makePartyMon } from '../../../game/rpg/party';
import { BattleService } from '../../battle/battle.service';
import type { PadState } from '../../../core/input/gamepad';
import { RpgService } from '../rpg.service';
import { BoardPanelComponent } from './board-panel';
import { CampPanelComponent } from './camp-panel';
import { GardenPanelComponent } from './garden-panel';
import { drivePadLayer } from './pad-navigation';

describe('camp, garden and board panels', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: SfxService, useValue: { play: vi.fn() } },
        { provide: PokeApiClient, useValue: {} },
        { provide: BattleService, useValue: {} },
      ],
    });
  });

  function game(patch: object = {}): RpgService {
    const svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    svc.game.set({ ...svc.game()!, map: 'route-1', x: 5, y: 5, party: [makePartyMon('charmander', 4, 10, 30)], ...patch });
    svc.dialogue.set(null);
    svc.phase.set('overworld');
    return svc;
  }

  async function render<T>(type: new () => T): Promise<{ fixture: ComponentFixture<T>; el: HTMLElement; status: () => string }> {
    const fixture = TestBed.createComponent(type);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, status: () => el.querySelector('[role="status"]')!.textContent!.trim() };
  }
  const buttons = (el: HTMLElement, selector: string) => [...el.querySelectorAll<HTMLButtonElement>(selector)];

  it('cooks what the bag allows and asks before replacing a meal', async () => {
    const svc = game({ bag: { 'cheri-berry': 2, 'pecha-berry': 3 } });
    svc.openCamp();
    const { fixture, el, status } = await render(CampPanelComponent);
    const cookButtons = () => buttons(el, '.cook');
    expect(cookButtons().map((b) => b.disabled)).toEqual([false, true, false, true, true]);
    cookButtons()[0]!.click();
    await fixture.whenStable();
    expect(status()).toContain('Spicy Skewer');
    cookButtons()[2]!.click();
    await fixture.whenStable();
    expect(svc.game()!.camp!.meal).toBe('skewer');
    expect(status()).toBe('Tap again to replace the active meal.');
    cookButtons()[2]!.click();
    await fixture.whenStable();
    expect(svc.game()!.camp!.meal).toBe('compote');
    // the pressed button is disabled now: focus stays in the dialog
    expect(el.querySelector('[role="dialog"]')!.contains(document.activeElement)).toBe(true);
    fixture.destroy();
  });

  it('closes with its button, Escape, X and the gamepad', async () => {
    const svc = game();
    const press: PadState = { nav: null, aPressed: false, bPressed: true } as PadState;
    const closers: ((el: HTMLElement) => void)[] = [
      (el) => el.querySelector<HTMLElement>('[data-pad-back]')!.click(),
      (el) => el.querySelector('.pnl')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
      (el) => el.querySelector('.pnl')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true })),
      (el) => drivePadLayer(el, 'panel', press, () => svc.closeMenu()),
    ];
    for (const close of closers) {
      svc.openCamp();
      const { fixture, el } = await render(CampPanelComponent);
      close(el);
      expect(svc.phase()).toBe('overworld');
      fixture.destroy();
      el.remove();
    }
  });

  it('plants a berry and shows how long it takes', async () => {
    const svc = game({ map: 'home-town', x: 5, y: 9, bag: { 'leppa-berry': 1 } });
    svc.interact();
    const { fixture, el, status } = await render(GardenPanelComponent);
    buttons(el, '.plant')[0]!.click();
    await fixture.whenStable();
    expect(status()).toBe('You planted a Leppa Berry.');
    expect(el.textContent).toContain('Leppa Berry: ready in 12 h 0 min');
    buttons(el, '.water')[0]!.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Leppa Berry: ready in 9 h 0 min');
    expect(buttons(el, '.water')[0]!.disabled).toBe(true);
    fixture.destroy();
  });

  it('lists three tasks and pays a delivery', async () => {
    const svc = game({ map: 'home-town', x: 10, y: 4, facing: 'left', bag: { 'cheri-berry': 3, 'pecha-berry': 3, 'oran-berry': 3, 'leppa-berry': 3 } });
    svc.interact();
    const { fixture, el, status } = await render(BoardPanelComponent);
    expect(el.querySelectorAll('.pnl-card')).toHaveLength(3);
    const ready = buttons(el, '.claim').filter((b) => !b.disabled);
    expect(ready).toHaveLength(1);
    ready[0]!.click();
    await fixture.whenStable();
    expect(status()).toContain('You received');
    expect(el.textContent).toContain('Done for today');
    fixture.destroy();
  });
});
