import { Router, provideRouter } from '@angular/router';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DE } from '../../core/i18n/de.bundle';
import { appStore } from '../../core/storage/envelope-store';
import { battleReport, type BattleMode } from '../../game/progress/events';
import { applyProgress } from '../../game/progress/store';
import { DIARY_MODES, DiaryComponent } from './diary';

function fight(mode: BattleMode, won: boolean, day = '2026-12-23'): void {
  applyProgress(appStore, battleReport({ mode, won, turns: 3, used: [], foes: [] }), day);
}

describe('DiaryComponent', () => {
  let fixture: ComponentFixture<DiaryComponent>;
  const el = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    [...el().querySelectorAll(selector)].map((e) => e.textContent!.trim());

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  function mount(): void {
    fixture = TestBed.createComponent(DiaryComponent);
    fixture.detectChanges();
  }

  it('says that it starts now while nothing was counted, and leads to a battle', () => {
    mount();
    expect(el().textContent).toContain('From now on it counts your battles.');
    expect(el().querySelector('.totals')).toBeNull();
    expect(el().textContent).not.toContain('Counting since');
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    el().querySelector<HTMLButtonElement>('pv-state button')!.click();
    expect(go).toHaveBeenCalledWith('/battle');
  });

  it('shows the start day, the totals and the wins of each mode played', () => {
    fight('spire', false, '2026-12-20');
    fight('quick', true);
    fight('quick', true);
    mount();
    const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });
    expect(texts('.since')).toEqual([
      `Counting since ${day.format(new Date('2026-12-20T00:00:00Z'))}`,
    ]);
    expect(texts('.totals dt')).toEqual(['Battles', 'Won', 'Win rate']);
    expect(texts('.totals dd')).toEqual(['3', '2', '66%']);
    expect(texts('.modes .name')).toEqual(['Quick battle', 'Ascension Spire']);
    expect(texts('.modes .won')).toEqual(['2 of 2 won', '0 of 1 won']);
  });

  it('leaves the start day out when a damaged diary has lost it', () => {
    appStore.write('progress:journal', { since: 5, modes: { quick: { n: 2, w: 1 } } });
    mount();
    expect(texts('.totals dd')).toEqual(['2', '1', '50%']);
    expect(el().textContent).not.toContain('Counting since');
  });

  it('shows 100% only when every battle was won', () => {
    for (let i = 0; i < 299; i++) fight('quick', true);
    fight('quick', false);
    mount();
    expect(texts('.totals dd')[2]).toBe('99%');
  });

  it('follows a battle that ends in another tab', () => {
    mount();
    fight('arena', true);
    appStore.handleStorageEvent({ key: 'pv:progress:journal' });
    fixture.detectChanges();
    expect(texts('.modes .name')).toEqual(['Arena']);
  });

  // The names reach the pipe as data, so the i18n check does not see them.
  it('names every mode in German', () => {
    for (const { label } of Object.values(DIARY_MODES)) expect(DE[label], label).toBeTruthy();
  });
});
