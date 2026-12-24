/* eslint-disable @typescript-eslint/unbound-method */
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStore } from '../../core/storage/envelope-store';
import { SaveService } from '../../core/storage/save.service';
import { ToastService } from '../../core/ui/toast/toast.service';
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
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: ToastService, useValue: toast },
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

  it('leads from the coins record to the coin shop', async () => {
    await mount();
    const links = root().querySelectorAll('a.record');
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute('href')).toBe('/shop');
    expect(links[0]!.textContent).toContain('Coins banked');
    expect(links[0]!.textContent).toContain('Coin Shop');
  });

  it('frames the card only with a frame that was bought', async () => {
    const card = () =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.id-card')!;
    localStorage.setItem('pv:shop:worn', '{"v":1,"data":{"frame":"frame:stars"}}');
    await mount();
    expect(card().classList).not.toContain('framed');
    appStore.write('shop:owned', { 'frame:stars': 400 });
    appStore.handleStorageEvent({ key: 'pv:shop:owned' });
    await fixture.whenStable();
    expect(card().classList).toContain('framed');
    expect(card().style.getPropertyValue('--frame-lines')).toContain('data:image/svg+xml');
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

  it('links to the settings page instead of holding the switches and the backup', async () => {
    await mount();
    const link = root().querySelector<HTMLAnchorElement>('a.settings-card')!;
    expect(link.getAttribute('href')).toBe('/settings');
    expect(link.textContent).toContain('Settings and backup');
    expect(root().querySelector('[role="switch"], .theme-chip, input[type="file"]')).toBeNull();
    expect(text()).not.toContain('Reset all progress');
  });

  it('exposes rank progress as a named progressbar and keeps the headings in order', async () => {
    await mount();
    const bar = root().querySelector('.rank-bar')!;
    expect(bar.getAttribute('role')).toBe('progressbar');
    expect(bar.getAttribute('aria-label')).toMatch(/^Rank progress \d+%$/);
    expect(bar.getAttribute('aria-valuenow')).toMatch(/^\d+$/);
    expect(root().querySelector('h3, h4')).toBeNull();
    const headings = [...root().querySelectorAll('h2')].map((h) => h.textContent);
    expect(headings).toEqual(['Mastery', 'Records', 'Achievements']);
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
});
