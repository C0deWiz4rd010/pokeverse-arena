import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicService } from '../../core/audio/music.service';
import { SfxService } from '../../core/audio/sfx.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { appStore } from '../../core/storage/envelope-store';
import { ThemeService } from '../../core/theme/theme.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { LESSON_KEY } from '../../game/rpg/tutorial';
import { SettingsComponent } from './settings';

describe('SettingsComponent', () => {
  let fixture: ComponentFixture<SettingsComponent>;
  let sfx: {
    muted: ReturnType<typeof signal<boolean>>;
    volume: ReturnType<typeof signal<number>>;
    setMuted: ReturnType<typeof vi.fn>;
    setVolume: ReturnType<typeof vi.fn>;
  };
  let music: {
    enabled: ReturnType<typeof signal<boolean>>;
    offByDataSaver: ReturnType<typeof signal<boolean>>;
    volume: ReturnType<typeof signal<number>>;
    setEnabled: ReturnType<typeof vi.fn>;
    setVolume: ReturnType<typeof vi.fn>;
  };
  let haptics: {
    supported: boolean;
    enabled: ReturnType<typeof signal<boolean>>;
    offByReducedMotion: ReturnType<typeof signal<boolean>>;
    toggle: ReturnType<typeof vi.fn>;
  };

  const root = () => fixture.nativeElement as HTMLElement;
  const text = () => root().textContent ?? '';
  const flush = async () => {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const byText = (label: string) =>
    [...root().querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes(label),
    );

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(SettingsComponent);
    await flush();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    sfx = {
      muted: signal(false),
      volume: signal(0.6),
      setMuted: vi.fn((on: boolean) => sfx.muted.set(on)),
      setVolume: vi.fn(),
    };
    music = {
      enabled: signal(true),
      offByDataSaver: signal(false),
      volume: signal(0.5),
      setEnabled: vi.fn((on: boolean) => music.enabled.set(on)),
      setVolume: vi.fn(),
    };
    haptics = {
      supported: true,
      enabled: signal(true),
      offByReducedMotion: signal(false),
      toggle: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: SfxService, useValue: sfx },
        { provide: MusicService, useValue: music },
        { provide: HapticsService, useValue: haptics },
      ],
    });
  });

  it('has its own music switch and volume, quiet while sound is muted', async () => {
    await mount();
    const row = () => root().querySelector<HTMLButtonElement>('.music-row')!;
    const slider = () => root().querySelector<HTMLInputElement>('.music-vol input')!;
    expect(row().getAttribute('aria-checked')).toBe('true');
    expect(slider().value).toBe('50');
    expect(slider().getAttribute('aria-label')).toBe('Music volume');
    slider().value = '30';
    slider().dispatchEvent(new Event('input'));
    expect(music.setVolume).toHaveBeenCalledWith(0.3);
    row().click();
    await flush();
    expect(music.setEnabled).toHaveBeenCalledWith(false);
    expect(row().getAttribute('aria-checked')).toBe('false');
    expect(slider().disabled).toBe(true);

    music.enabled.set(true);
    sfx.muted.set(true);
    await flush();
    expect(slider().disabled).toBe(true);
    expect(row().getAttribute('aria-describedby')).toBe('music-muted-hint');
    expect(row().textContent).toContain('Silent while sound effects are off');
  });

  it('explains music that is off to save data', async () => {
    music.enabled.set(false);
    music.offByDataSaver.set(true);
    await mount();
    const row = root().querySelector<HTMLButtonElement>('.music-row')!;
    expect(row.getAttribute('aria-describedby')).toBe('music-data-hint');
    expect(row.textContent).toContain('save data');
  });

  it('leads from the colours to the coin shop', async () => {
    await mount();
    expect(root().querySelector('.colours a')!.getAttribute('href')).toBe('/shop');
  });

  it('switches the single-key shortcuts off and on', async () => {
    await mount();
    const row = byText('Single-key shortcuts')!;
    expect(row.getAttribute('aria-checked')).toBe('true');
    row.click();
    await flush();
    expect(row.getAttribute('aria-checked')).toBe('false');
    expect(TestBed.inject(ShortcutsService).enabled()).toBe(false);
  });

  it('switches the accent theme and the language', async () => {
    await mount();
    const chips = [...root().querySelectorAll<HTMLButtonElement>('.colours .theme-chip')];
    expect(chips[0]!.getAttribute('aria-pressed')).toBe('true');
    chips[1]!.click();
    await flush();
    expect(TestBed.inject(ThemeService).themeId()).toBe(TestBed.inject(ThemeService).themes[1]!.id);
    expect(chips[1]!.classList.contains('on')).toBe(true);

    const langs = [...root().querySelectorAll<HTMLButtonElement>('.lang-chip')];
    expect(langs.length).toBeGreaterThan(1);
    const other = langs.find((l) => l.getAttribute('aria-pressed') === 'false')!;
    other.click();
    // German is a lazy chunk: the locale only changes once the dictionary has loaded.
    await vi.waitFor(
      () => expect(TestBed.inject(I18nService).locale()).toBe(other.getAttribute('lang')),
      { timeout: 10_000 },
    );
    await TestBed.inject(I18nService).set('en');
  });

  it('toggles sound and volume, and haptics when supported', async () => {
    await mount();
    const sound = root().querySelector<HTMLButtonElement>('.setting-row')!;
    expect(sound.getAttribute('aria-checked')).toBe('true');
    sound.click();
    expect(sfx.setMuted).toHaveBeenCalledWith(true);
    await flush();
    expect(root().querySelector('.vol-row')!.classList.contains('off')).toBe(true);
    expect(root().querySelector<HTMLInputElement>('.vol-row input')!.disabled).toBe(true);

    sfx.muted.set(false);
    await flush();
    const slider = root().querySelector<HTMLInputElement>('.vol-row input')!;
    slider.value = '35';
    slider.dispatchEvent(new Event('input'));
    expect(sfx.setVolume).toHaveBeenCalledWith(0.35);

    byText('Haptic feedback')!.click();
    expect(haptics.toggle).toHaveBeenCalled();
  });

  it('says next to the switch why reduced motion left vibration off', async () => {
    await mount();
    const row = () => byText('Haptic feedback')!;
    expect(row().hasAttribute('aria-describedby')).toBe(false);

    haptics.enabled.set(false);
    haptics.offByReducedMotion.set(true);
    await flush();
    const hint = root().querySelector(`#${row().getAttribute('aria-describedby')}`)!;
    expect(hint.textContent).toContain('reduced motion');
  });

  it('switches the Pokémon cries off and on, once per tap', async () => {
    await mount();
    const row = () => root().querySelector<HTMLButtonElement>('.cry-row')!;
    expect(row().getAttribute('aria-checked')).toBe('true');
    row().click();
    await flush();
    expect(row().getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem('cry:muted')).toBe('1');
    row().click();
    await flush();
    expect(row().getAttribute('aria-checked')).toBe('true');
    expect(localStorage.getItem('cry:muted')).toBe('0');
  });

  it('keeps the chosen battle speed, and arrow keys move it', async () => {
    localStorage.setItem('pv:battle:speed', '2');
    await mount();
    const radios = [...root().querySelectorAll<HTMLButtonElement>('.speed-row [role="radio"]')];
    const checked = () => radios.map((r) => r.getAttribute('aria-checked') === 'true');
    expect(checked()).toEqual([false, true, false]);
    radios[2]!.click();
    await flush();
    expect(checked()).toEqual([false, false, true]);
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, -1, 0]);
    expect(localStorage.getItem('pv:battle:speed')).toBe('3');
    radios[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await flush();
    expect(localStorage.getItem('pv:battle:speed')).toBe('1');
  });

  it('switches the battle coach off and on', async () => {
    await mount();
    const row = () => root().querySelector<HTMLButtonElement>('.coach-row')!;
    expect(row().getAttribute('aria-checked')).toBe('true');
    row().click();
    await flush();
    expect(row().getAttribute('aria-checked')).toBe('false');
    expect(localStorage.getItem('pv:battle:coach')).toBe('off');
    row().click();
    await flush();
    expect(localStorage.getItem('pv:battle:coach')).toBe('on');
  });

  it('has the next Adventure battle explained again, and takes that back', async () => {
    const stored = () => appStore.read<string | null>(LESSON_KEY, null);
    appStore.write(LESSON_KEY, 'done');
    await mount();
    const button = () => root().querySelector<HTMLButtonElement>('.help-btn')!;
    const link = () => root().querySelector('.open-adventure');
    const status = () => root().querySelector('.help-row [role="status"]')!.textContent;
    expect(button().textContent?.trim()).toBe('Explain my next battle');
    expect(link()).toBeNull();

    const first = button();
    first.focus();
    first.click();
    await flush();
    expect(stored()).toBe('wanted');
    expect(status()).toContain('will be explained');
    expect(link()!.getAttribute('href')).toBe('/adventure');
    expect(button()).toBe(first);
    expect(document.activeElement).toBe(first);

    button().click();
    await flush();
    // Not 'done': that would also take the hints of the very first battle from a newcomer.
    expect(stored()).toBeNull();
    expect(button().textContent?.trim()).toBe('Explain my next battle');
    expect(link()).toBeNull();
  });

  it('follows a battle in another tab that used the help up', async () => {
    appStore.write(LESSON_KEY, 'wanted');
    await mount();
    document.body.appendChild(root());
    root().querySelector<HTMLAnchorElement>('.open-adventure')!.focus();

    appStore.write(LESSON_KEY, 'done');
    appStore.handleStorageEvent({ key: `pv:${LESSON_KEY}` });
    await flush();
    expect(root().querySelector('.open-adventure')).toBeNull();
    expect(document.activeElement).toBe(root().querySelector('.help-btn'));
    root().remove();
  });

  it('holds backup and reset', async () => {
    await mount();
    for (const label of [
      'Export save',
      'Import save',
      'Refresh Pokémon data',
      'Reset all progress',
    ])
      expect(byText(label), label).toBeDefined();
  });

  it('says that movement follows the device', async () => {
    await mount();
    expect(text()).toContain('reduce motion');
  });

  it('hides the haptics switch on devices without vibration', async () => {
    haptics.supported = false;
    await mount();
    expect(text()).not.toContain('Haptic feedback');
  });
});
