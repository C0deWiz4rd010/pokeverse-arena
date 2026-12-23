import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nService } from '../../../core/i18n/i18n.service';
import { makePartyMon } from '../../../game/rpg/party';
import { TeamBuilderService } from '../../team-builder/team-builder.service';
import { RpgService } from '../rpg.service';
import { IndividualService } from '../state/individual.service';
import { TeamExportComponent } from './team-export';

describe('TeamExportComponent', () => {
  const party = [1, 4, 7].map((id, i) => ({ ...makePartyMon('pikachu', id, 10, 30), uid: `m${i}` }));
  const team = signal<unknown[]>([]);
  const stored = signal<unknown[]>([]);
  const addStored = vi.fn(async (list: readonly unknown[]) => ({ added: list.length, waiting: 0, duplicates: 0, noRoom: 0 }));

  beforeEach(() => {
    TestBed.resetTestingModule();
    addStored.mockClear();
    team.set(new Array(4).fill({}));
    stored.set([]);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: RpgService, useValue: { party: signal(party), game: signal({ box: [] }), persist: vi.fn() } },
        { provide: IndividualService, useValue: { ensure: vi.fn(async () => undefined) } },
        { provide: TeamBuilderService, useValue: { ready: Promise.resolve(), team, pending: signal([]), stored, holds: () => false, addStored } },
      ],
    });
    // On the CI machine (never locally) this file starts in German; the log is to find out why.
    const start = { stored: localStorage.getItem('pv:locale'), keys: Object.keys(localStorage), languages: navigator.languages, html: document.documentElement.lang };
    const i18n = TestBed.inject(I18nService);
    console.log('LOCALE', JSON.stringify({ ...start, locale: i18n.locale(), pending: i18n.pending() }));
    void i18n.set('en');
  });

  async function open(): Promise<{ fixture: ComponentFixture<TeamExportComponent>; boxes: () => HTMLInputElement[] }> {
    const fixture = TestBed.createComponent(TeamExportComponent);
    await fixture.whenStable();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, boxes: () => [...el.querySelectorAll('input')] };
  }

  it('ticks the party as far as it fits and copies only that', async () => {
    const { fixture, boxes } = await open();
    expect(boxes().map((b) => [b.checked, b.disabled])).toEqual([[true, false], [true, false], [false, true]]);
    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('.confirm')!.click();
    await fixture.whenStable();
    expect(addStored).toHaveBeenCalledTimes(1);
    expect(addStored.mock.calls[0]![0]).toMatchObject([{ id: 1 }, { id: 4 }]);
    expect(el.querySelector('[role="status"]')!.textContent).toContain('2 Pokémon copied.');
  });

  it('closes with Escape from a checkbox and keeps the focus after copying', async () => {
    const { fixture, boxes } = await open();
    const el = fixture.nativeElement as HTMLElement;
    document.body.append(el);
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    boxes()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(closed).toHaveBeenCalledTimes(1);
    el.querySelector<HTMLButtonElement>('.confirm')!.click();
    await fixture.whenStable();
    expect(document.activeElement?.id).toBe('export-title');
    el.remove();
  });

  it('says so when the roster is full, and closes from Back', async () => {
    team.set(new Array(6).fill({}));
    const { fixture, boxes } = await open();
    const el = fixture.nativeElement as HTMLElement;
    expect(boxes().every((b) => b.disabled)).toBe(true);
    expect(el.querySelector('[role="status"]')!.textContent).toContain('nothing is overwritten');
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    el.querySelector<HTMLButtonElement>('[data-pad-back]')!.click();
    expect(closed).toHaveBeenCalled();
  });
});
