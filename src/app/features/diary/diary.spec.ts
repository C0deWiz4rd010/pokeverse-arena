import { Router, provideRouter } from '@angular/router';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEX_INDEX_LOADER } from '../../core/api/dex-index';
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

  /** Answers with the first names of the Pokédex, or fails as it does offline. */
  let loadIndex = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    loadIndex = vi.fn(() =>
      Promise.resolve(['bulbasaur', 'ivysaur', 'venusaur'].map((name) => ({ name, types: [] }))),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DEX_INDEX_LOADER, useValue: () => loadIndex() as unknown },
      ],
    });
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
    expect(loadIndex).not.toHaveBeenCalled();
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

  const mon = (id: number) => ({ id, types: [] });
  const alts = () =>
    [...el().querySelectorAll('.recent img')].map((img) => img.getAttribute('alt'));

  it('lists the last battles, newest first, with word, mode, turns and Pokémon', async () => {
    const book = (won: boolean, turns: number, used: number[], foes: number[]) =>
      applyProgress(
        appStore,
        battleReport({
          mode: won ? 'arena' : 'adventure',
          won,
          turns,
          used: used.map(mon),
          foes: foes.map(mon),
        }),
        '2026-12-23',
      );
    book(false, 1, [1], [2]);
    book(true, 9, [1, 3], [10_100]);
    mount();
    await fixture.whenStable();
    fixture.detectChanges();
    const rows = texts('.recent li').map((row) => row.replace(/\s+/g, ' '));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatch(/^Won Arena .+ · 9 turns$/);
    expect(rows[1]).toMatch(/^Lost Adventure .+ · 1 turn vs$/);
    expect(alts()).toEqual(['Bulbasaur', 'Venusaur', 'Bulbasaur', 'Ivysaur']);
  });

  it('names a picture by its number while the names cannot be loaded', async () => {
    loadIndex.mockRejectedValue(new Error('offline'));
    const battle = { mode: 'quick', won: true, turns: 1, used: [mon(25)], foes: [] } as const;
    applyProgress(appStore, battleReport(battle), '2026-12-23');
    mount();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(alts()).toEqual(['No. 25']);
  });

  it('says why wild battles are missing in the list', () => {
    const wild = {
      mode: 'adventure',
      won: true,
      wild: true,
      turns: 1,
      used: [],
      foes: [],
    } as const;
    applyProgress(appStore, battleReport(wild), '2026-12-23');
    mount();
    expect(texts('.modes .won')).toEqual(['1 of 1 won']);
    expect(el().querySelector('.recent')).toBeNull();
    expect(texts('.hint')).toEqual(['Wild battles only count in the numbers.']);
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
