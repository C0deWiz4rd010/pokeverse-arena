/* eslint-disable @typescript-eslint/unbound-method */
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SfxService } from '../../core/audio/sfx.service';
import { MusicService } from '../../core/audio/music.service';
import { HapticsService } from '../../core/haptics/haptics.service';
import { CacheService } from '../../core/cache/cache.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { SaveService } from '../../core/storage/save.service';
import { ThemeService } from '../../core/theme/theme.service';
import { ToastService } from '../../core/ui/toast/toast.service';
import { ConfirmService } from '../../core/ui/confirm/confirm.service';
import { ShortcutsService } from '../../core/ui/keyboard';
import { PokedexService } from '../pokedex/pokedex.service';
import { ProfileComponent } from './profile';
import { ProfileService } from './profile.service';

/** A canvas 2D context that accepts every call (jsdom has none). */
function fakeContext(): CanvasRenderingContext2D {
  const store: Record<string | symbol, unknown> = {};
  return new Proxy(store, {
    get: (t, p) => {
      if (p === 'measureText') return () => ({ width: 10 });
      if (p in t) return t[p];
      if (typeof p === 'string' && p.startsWith('create')) return () => ({ addColorStop() {} });
      return () => undefined;
    },
    set: (t, p, v) => {
      t[p] = v;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('ProfileComponent', () => {
  let fixture: ComponentFixture<ProfileComponent>;
  let toast: { show: ReturnType<typeof vi.fn> };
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
  let cache: {
    loadState: ReturnType<typeof vi.fn>;
    deleteState: ReturnType<typeof vi.fn>;
    clearApiCache: ReturnType<typeof vi.fn>;
  };
  let anchorClick: ReturnType<typeof vi.spyOn>;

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
    fixture = TestBed.createComponent(ProfileComponent);
    await flush();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    toast = { show: vi.fn() };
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
    cache = {
      loadState: vi.fn(() => Promise.resolve(undefined)),
      deleteState: vi.fn(() => Promise.resolve()),
      clearApiCache: vi.fn(() => Promise.resolve()),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ToastService, useValue: toast },
        { provide: CacheService, useValue: cache },
        { provide: SfxService, useValue: sfx },
        { provide: MusicService, useValue: music },
        { provide: HapticsService, useValue: haptics },
        { provide: PokedexService, useValue: { favorites: signal(new Set([25, 6, 1, 4])) } },
      ],
    });
    anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.assign(URL, {
      createObjectURL: vi.fn(() => 'blob:fake'),
      revokeObjectURL: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders identity, rank, records, mastery and achievements', async () => {
    const save = TestBed.inject(SaveService);
    save.write('arena:badges', ['a', 'b']);
    save.write('world:caught', [1, 2, 3]);
    await mount();

    expect(root().querySelector('.id-name strong')!.textContent).toBe('Trainer');
    expect(text()).toContain('Rising Challenger');
    expect(root().querySelector('.rank-badge')!.textContent).toContain('Rookie');
    expect(root().querySelector('.rank-next')!.textContent).toContain('to Adept');
    expect(root().querySelectorAll('.record')).toHaveLength(25);
    expect(text()).toContain(`2 / ${TestBed.inject(ProfileService).state().totalBadges}`);
    expect(root().querySelectorAll('.bar-row')).toHaveLength(6);
    expect(root().querySelectorAll('.ach')).toHaveLength(
      TestBed.inject(ProfileService).totalAchievements,
    );
    // unlocked achievements sort first
    expect(root().querySelector('.ach')!.classList.contains('on')).toBe(true);
    expect(root().querySelector('.ring-label strong')!.textContent).toContain('%');
  });

  it('measures mastery against the real maxima (Spire 15 floors, ascension 10)', async () => {
    TestBed.inject(SaveService).write('spire:meta', {
      bestDepth: 12,
      clears: 0,
      bankedCoins: 0,
      ascension: 5,
      chimeraWins: 0,
    });
    await mount();
    const bars = [...root().querySelectorAll<HTMLElement>('.bar-row .bar-fill')];
    expect(bars[1]!.style.width).toBe('80%'); // floor 12 of 15
    expect(bars[2]!.style.width).toBe('50%'); // tier 5 of 10
    expect(text()).toContain('/1025');
  });

  it('shows progress on locked counter achievements', async () => {
    TestBed.inject(SaveService).write('world:caught', [1, 2, 3]);
    await mount();
    const registrar = [...root().querySelectorAll('.ach')].find((a) =>
      a.textContent!.includes('Registrar'),
    )!;
    const bar = registrar.querySelector('[role="progressbar"]')!;
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('aria-valuemax')).toBe('50');
    expect(registrar.textContent).toContain('3 / 50');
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

  it('switches the single-key shortcuts off and on', async () => {
    await mount();
    const row = byText('Single-key shortcuts')!;
    expect(row.getAttribute('aria-checked')).toBe('true');
    row.click();
    await flush();
    expect(row.getAttribute('aria-checked')).toBe('false');
    expect(TestBed.inject(ShortcutsService).enabled()).toBe(false);
  });

  it('opens the save import from a real, focusable button', async () => {
    await mount();
    const btn = byText('Import save')!;
    expect(btn.tagName).toBe('BUTTON');
    const input = root().querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input.hasAttribute('hidden')).toBe(false);
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    btn.click();
    expect(click).toHaveBeenCalled();
  });

  it('shows the max rank message once the top tier is reached', async () => {
    const save = TestBed.inject(SaveService);
    save.write('spire:meta', {
      bestDepth: 12,
      clears: 10,
      bankedCoins: 0,
      ascension: 5,
      chimeraWins: 0,
    });
    await mount();
    expect(root().querySelector('.rank-next.maxed')!.textContent).toContain('Max rank reached');
  });

  it('edits and persists the trainer identity', async () => {
    await mount();
    root().querySelector<HTMLButtonElement>('.id-name .link')!.click();
    await flush();

    const [name, title] = [...root().querySelectorAll<HTMLInputElement>('.id-edit input')];
    expect(name!.value).toBe('Trainer');
    name!.value = 'Red';
    name!.dispatchEvent(new Event('input'));
    title!.value = 'Champion';
    title!.dispatchEvent(new Event('input'));
    byText('Save')!.click();
    await flush();

    expect(root().querySelector('.id-name strong')!.textContent).toBe('Red');
    expect(text()).toContain('Champion');
    expect(root().querySelector('.id-edit')).toBeNull();
    expect(TestBed.inject(SaveService).read('profile:identity', null)).toEqual({
      name: 'Red',
      title: 'Champion',
    });
  });

  it('switches the accent theme and the language', async () => {
    await mount();
    const chips = [
      ...root().querySelectorAll<HTMLButtonElement>('.themes')[0]!.querySelectorAll('button'),
    ];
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

  it('exposes rank progress as a named progressbar and keeps the headings in order', async () => {
    await mount();
    const bar = root().querySelector('.rank-bar')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toMatch(/^Rank progress \d+%$/);
    expect(bar.getAttribute('aria-valuenow')).toMatch(/^\d+$/);
    expect(root().querySelector('h3, h4')).toBeNull();
    expect(root().querySelectorAll('h2.h').length).toBeGreaterThan(3);
  });

  it('hides the haptics switch on devices without vibration', async () => {
    haptics.supported = false;
    await mount();
    expect(text()).not.toContain('Haptic feedback');
  });

  describe('trainer card', () => {
    beforeEach(() => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => fakeContext() as never,
      );
      vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
        cb(new Blob(['png'], { type: 'image/png' })),
      );
      vi.stubGlobal(
        'Image',
        class {
          crossOrigin = '';
          onload: (() => void) | null = null;
          onerror: (() => void) | null = null;
          set src(_v: string) {
            queueMicrotask(() => this.onerror?.());
          }
        },
      );
    });

    it('shares the rendered PNG through the native share sheet when files are supported', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', { value: share, configurable: true });
      await mount();
      byText('Share Trainer Card')!.click();
      await vi.waitFor(() => expect(share).toHaveBeenCalled());
      const arg = share.mock.calls[0]![0] as { files: File[] };
      expect(arg.files[0]!.name).toBe('trainer-card.png');
      expect(toast.show).not.toHaveBeenCalled();
      await flush();
      expect(byText('Share Trainer Card')!.disabled).toBe(false);
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });

    it('falls back to a download with a confirmation toast', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout'] });
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
      await mount();
      byText('Share Trainer Card')!.click();
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(anchorClick).toHaveBeenCalled();
      expect(toast.show.mock.calls[0]![0].title).toBe('Trainer Card saved');
      vi.advanceTimersByTime(4000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    });

    it('reports a failure but stays quiet when the share sheet is dismissed', async () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
      await mount();
      byText('Share Trainer Card')!.click();
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(toast.show.mock.calls[0]![0].title).toBe('Could not create the card');

      toast.show.mockClear();
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
        () => fakeContext() as never,
      );
      Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
      Object.defineProperty(navigator, 'share', {
        value: vi.fn().mockRejectedValue(new DOMException('x', 'AbortError')),
        configurable: true,
      });
      await flush();
      byText('Share Trainer Card')!.click();
      await vi.waitFor(() => expect(navigator.share).toHaveBeenCalled());
      await flush();
      expect(toast.show).not.toHaveBeenCalled();
      Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
      Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    });
  });

  describe('backup', () => {
    it('exports every owned save as a JSON download', async () => {
      localStorage.setItem('pv:arena:badges', '{"v":1,"data":["a"]}');
      localStorage.setItem('unrelated', 'x');
      let blob: Blob | undefined;
      (URL.createObjectURL as ReturnType<typeof vi.fn>).mockImplementation((b: Blob) => {
        blob = b;
        return 'blob:fake';
      });
      await mount();
      root().querySelector<HTMLButtonElement>('.data-actions .btn')!.click();

      await vi.waitFor(() => expect(anchorClick).toHaveBeenCalled());
      const json = JSON.parse(await blob!.text()) as {
        app: string;
        entries: Record<string, string>;
      };
      expect(json.app).toBe('pokeverse-arena');
      expect(Object.keys(json.entries)).toContain('pv:arena:badges');
      expect(Object.keys(json.entries)).not.toContain('unrelated');
      expect(toast.show.mock.calls[0]![0].title).toBe('Save exported');
    });

    it('reports an export failure', async () => {
      (URL.createObjectURL as ReturnType<typeof vi.fn>).mockImplementation(() => {
        throw new Error('nope');
      });
      await mount();
      root().querySelector<HTMLButtonElement>('.data-actions .btn')!.click();
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(toast.show.mock.calls[0]![0].title).toBe('Export failed');
    });

    const importFile = async (content: string): Promise<void> => {
      const input = root().querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(input, 'files', {
        value: [new File([content], 'save.json', { type: 'application/json' })],
        configurable: true,
      });
      input.dispatchEvent(new Event('change'));
      for (let i = 0; i < 50; i++) await Promise.resolve();
    };

    it('ignores an empty file selection', async () => {
      await mount();
      const input = root().querySelector<HTMLInputElement>('input[type="file"]')!;
      input.dispatchEvent(new Event('change'));
      for (let i = 0; i < 10; i++) await Promise.resolve();
      expect(toast.show).not.toHaveBeenCalled();
    });

    it('rejects a file that is not a backup', async () => {
      await mount();
      await importFile('not json');
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      expect(toast.show.mock.calls[0]![0]).toMatchObject({
        title: 'Import failed',
        text: 'This file is not valid JSON.',
      });
    });

    const backupFile = (entries: Record<string, string>) =>
      JSON.stringify({ app: 'pokeverse-arena', format: 2, entries });
    const answer = (yes: boolean) =>
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(yes);

    it('does nothing when the restore is not confirmed', async () => {
      await mount();
      const ask = answer(false);
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      expect(ask.mock.calls[0]![0]).toMatchObject({ params: [1], danger: true });
      expect(localStorage.getItem('pv:arena:coins')).toBeNull();
    });

    it('replaces the local progress with the confirmed backup', async () => {
      localStorage.setItem('pv:spire:meta', '{"v":1,"data":{}}');
      await mount();
      answer(true);
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() =>
        expect(localStorage.getItem('pv:arena:coins')).toBe('{"v":1,"data":5}'),
      );
      expect(localStorage.getItem('pv:spire:meta')).toBeNull();
    });

    it('reports a restore that could not be written', async () => {
      await mount();
      answer(true);
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() =>
        expect(toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ title: 'Import failed' }),
        ),
      );
    });

    it('rejects an oversized file before reading it', async () => {
      await mount();
      const input = root().querySelector<HTMLInputElement>('input[type="file"]')!;
      const big = new File(['x'], 'save.json');
      Object.defineProperty(big, 'size', { value: 20_000_000 });
      Object.defineProperty(input, 'files', { value: [big], configurable: true });
      input.dispatchEvent(new Event('change'));
      await vi.waitFor(() =>
        expect(toast.show).toHaveBeenCalledWith(
          expect.objectContaining({ text: 'The backup is too large.' }),
        ),
      );
    });

    it('resets all progress only after confirmation and keeps settings', async () => {
      localStorage.setItem('pv:arena:coins', '{"v":1,"data":5}');
      // A preference that survives the reset (not the locale: that would leak German into
      // later spec files, which share one environment).
      localStorage.setItem('sfx:volume', '0.3');
      await mount();
      const ask = answer(false);
      const reset = Array.from(root().querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent!.includes('Reset all progress'),
      )!;
      reset.click();
      await vi.waitFor(() => expect(ask).toHaveBeenCalled());
      expect(localStorage.getItem('pv:arena:coins')).not.toBeNull();
      ask.mockResolvedValue(true);
      reset.click();
      await vi.waitFor(() => expect(localStorage.getItem('pv:arena:coins')).toBeNull());
      expect(localStorage.getItem('sfx:volume')).toBe('0.3');
      localStorage.removeItem('sfx:volume');
    });

    const volt = {
      id: 25,
      nickname: 'Volt',
      ability: 'static',
      moves: [],
      level: 12,
      natureName: 'Timid',
    };
    const resetButton = () =>
      [...root().querySelectorAll<HTMLButtonElement>('button')].find((b) =>
        b.textContent!.includes('Reset all progress'),
      )!;

    it('keeps the cached Pokémon data when offline', async () => {
      await mount();
      const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      byText('Refresh Pokémon data')!.click();
      await flush();
      expect(cache.clearApiCache).not.toHaveBeenCalled();
      expect(toast.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'You are offline' }),
      );
      online.mockReturnValue(true);
      byText('Refresh Pokémon data')!.click();
      await flush();
      expect(cache.clearApiCache).toHaveBeenCalledTimes(1);
      online.mockRestore();
    });

    it('keeps a live service from writing old state back after a reset', async () => {
      localStorage.setItem('pv:arena:coins', '{"v":1,"data":5}');
      await mount();
      answer(true);
      resetButton().click();
      await vi.waitFor(() => expect(localStorage.getItem('pv:arena:coins')).toBeNull());
      // e.g. the RPG flushing on `pagehide` while the page reloads
      expect(TestBed.inject(SaveService).write('arena:coins', 5)).toBe(false);
      expect(localStorage.getItem('pv:arena:coins')).toBeNull();
    });

    it('keeps a live service from overwriting a restored backup', async () => {
      await mount();
      answer(true);
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() => expect(localStorage.getItem('pv:arena:coins')).not.toBeNull());
      TestBed.inject(SaveService).write('arena:coins', 999);
      expect(localStorage.getItem('pv:arena:coins')).toBe('{"v":1,"data":5}');
    });

    it('lets saving continue when the restore failed', async () => {
      await mount();
      answer(true);
      const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() => expect(toast.show).toHaveBeenCalled());
      spy.mockRestore();
      expect(TestBed.inject(SaveService).write('arena:coins', 7)).toBe(true);
    });

    it('exports a roster that still lives in the old IndexedDB slot', async () => {
      cache.loadState.mockResolvedValue([volt]);
      let blob: Blob | undefined;
      (URL.createObjectURL as ReturnType<typeof vi.fn>).mockImplementation((b: Blob) => {
        blob = b;
        return 'blob:fake';
      });
      await mount();
      root().querySelector<HTMLButtonElement>('.data-actions .btn')!.click();
      await vi.waitFor(() => expect(blob).toBeDefined());
      const json = JSON.parse(await blob!.text()) as { entries: Record<string, string> };
      expect(json.entries['pv:team-builder:roster']).toContain('Volt');
      expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster');
    });

    it('still exports when the old slot cannot be read', async () => {
      cache.loadState.mockRejectedValue(new Error('idb'));
      await mount();
      root().querySelector<HTMLButtonElement>('.data-actions .btn')!.click();
      await vi.waitFor(() => expect(anchorClick).toHaveBeenCalled());
    });

    it('does not let the old roster come back after a reset or a restore', async () => {
      localStorage.setItem('pv:team-builder:roster', JSON.stringify({ v: 1, data: [volt] }));
      await mount();
      answer(true);
      resetButton().click();
      await vi.waitFor(() => expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster'));
      expect(localStorage.getItem('pv:team-builder:roster')).toBeNull();

      cache.deleteState.mockClear();
      await importFile(backupFile({ 'pv:arena:coins': '{"v":1,"data":5}' }));
      await vi.waitFor(() => expect(cache.deleteState).toHaveBeenCalledWith('team-builder:roster'));
    });
  });
});
