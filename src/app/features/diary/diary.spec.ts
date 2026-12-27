import { Router, provideRouter } from '@angular/router';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEX_INDEX_LOADER } from '../../core/api/dex-index';
import { DE } from '../../core/i18n/de.bundle';
import { appStore } from '../../core/storage/envelope-store';
import { dailyKey } from '../../game/daily/daily';
import { ACTIVITIES, battleReport, type BattleMode } from '../../game/progress/events';
import { applyProgress } from '../../game/progress/store';
import { DIARY_ACTIVITIES, DIARY_MODES, DiaryComponent } from './diary';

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

  describe('today', () => {
    const caught = (day: string) => applyProgress(appStore, { kind: 'catch', dex: 25 }, day);

    it('lists battles, catches and what else was finished', () => {
      const day = dailyKey();
      fight('quick', true, '2020-01-01');
      fight('quick', false, day);
      caught(day);
      caught(day);
      for (const what of ACTIVITIES) applyProgress(appStore, { kind: 'activity', what }, day);
      mount();
      expect(texts('.today li')).toEqual([
        '1 battle',
        '2 caught',
        'Daybook',
        'Contest',
        'Type training',
        'Safari Expedition',
        'Dex Poker',
        'Hatchery',
        'Rift Hunter',
      ]);
    });

    it('is left out on a day without anything', () => {
      fight('quick', true, '2020-01-01');
      caught('2020-01-01');
      mount();
      expect(el().querySelector('.today')).toBeNull();
    });

    it('does not call the diary empty when only the battles are missing', () => {
      caught(dailyKey());
      mount();
      expect(texts('.today li')).toEqual(['1 caught']);
      expect(texts('pv-state .title')).toEqual(['No battles yet.']);
    });

    describe('left open past midnight', () => {
      beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T23:50:00Z') });
        caught('2026-12-23');
        mount();
        expect(texts('.today li')).toEqual(['1 caught']);
        vi.setSystemTime(new Date('2026-12-24T07:00:00Z'));
      });
      afterEach(() => vi.useRealTimers());

      it.each([
        ['the tab is shown again', () => document.dispatchEvent(new Event('visibilitychange'))],
        ['the window gets the focus', () => window.dispatchEvent(new Event('focus'))],
      ])('starts the new day when %s', (_, comeBack) => {
        comeBack();
        fixture.detectChanges();
        expect(el().querySelector('.today')).toBeNull();
      });

      it('counts for the new day what another tab writes', () => {
        fight('quick', true, '2026-12-24');
        appStore.handleStorageEvent({ key: 'pv:progress:journal' });
        fixture.detectChanges();
        expect(texts('.today li')).toEqual(['1 battle']);
      });
    });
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

  /** The words of each card, with a space between its elements. */
  const cards = () =>
    [...el().querySelectorAll('.insights li')].map((card) =>
      [...card.querySelectorAll('h2, strong, span.detail, p:not(.partner), a')]
        .map((e) => e.textContent!.replace(/\s+/g, ' ').trim())
        .join(' '),
    );
  const book = (won: boolean, times: number, foe: 'water' | 'fire') => {
    const battle = battleReport({
      mode: 'quick',
      won,
      turns: 1,
      used: [{ id: 3, types: [] }],
      foes: [{ id: 2, types: [foe] }],
    });
    for (let i = 0; i < times; i++) applyProgress(appStore, battle, '2026-12-23');
  };

  it('says on each card that more battles are needed', () => {
    fight('quick', false);
    mount();
    expect(cards()).toEqual([
      'Best partner Play a few more battles to see this.',
      'Tricky for you Play a few more battles to see this.',
      'Wins in a row It starts with your next win.',
    ]);
  });

  it('names the best partner, the hard type with a way to practise, and the wins in a row', async () => {
    book(false, 4, 'water');
    book(false, 1, 'fire');
    book(true, 6, 'fire');
    book(true, 1, 'water');
    mount();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(cards()).toEqual([
      'Best partner Venusaur 7 wins together',
      'Tricky for you Water Against this type you won 1 of 5 battles Practise in the Type Lab',
      'Wins in a row 7 Best: 7',
    ]);
    expect(el().querySelector('.insights a')!.getAttribute('href')).toBe('/type-lab?tab=train');
  });

  it('says that no type is a problem only while none is below half', () => {
    book(true, 5, 'water');
    mount();
    expect(cards()[1]).toBe('Tricky for you No type is giving you trouble right now.');
    expect(el().querySelector('.insights a')).toBeNull();
  });

  it('offers practice, not praise, to a player who loses against every type', () => {
    book(false, 6, 'water');
    book(false, 6, 'fire');
    mount();
    expect(cards()[1]).toBe(
      'Tricky for you No type stands out yet. Practice helps you against all of them. Practise in the Type Lab',
    );
  });

  it('says that wild battles do not count for the wins in a row', () => {
    const adventure = (wild: boolean) => {
      const battle = { mode: 'adventure', won: true, wild, turns: 1, used: [], foes: [] } as const;
      applyProgress(appStore, battleReport(battle), '2026-12-23');
    };
    adventure(true);
    mount();
    expect(cards()[2]).toBe(
      'Wins in a row It starts with your next win. Wild battles do not count here.',
    );
    adventure(false);
    mount();
    expect(cards()[2]).toBe('Wins in a row 1 Best: 1 Wild battles do not count here.');
  });

  it('follows a battle that ends in another tab', () => {
    mount();
    fight('arena', true);
    appStore.handleStorageEvent({ key: 'pv:progress:journal' });
    fixture.detectChanges();
    expect(texts('.modes .name')).toEqual(['Arena']);
  });

  // The names reach the pipe as data, so the i18n check does not see them.
  it('names every mode and activity in German', () => {
    for (const { label } of [...Object.values(DIARY_MODES), ...Object.values(DIARY_ACTIVITIES)])
      expect(DE[label], label).toBeTruthy();
  });
});
