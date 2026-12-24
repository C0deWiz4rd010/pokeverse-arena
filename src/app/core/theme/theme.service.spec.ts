import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { appStore } from '../storage/envelope-store';
import { resetProgress } from '../storage/backup';
import { ACCENT_THEMES, ThemeService } from './theme.service';

const prop = (name: string): string => document.documentElement.style.getPropertyValue(name);

const FREE = ['aurora', 'ember', 'verdant', 'sakura', 'solar'];
const own = (id: string) => appStore.write('shop:owned', { [`accent:${id}`]: 150 });

describe('ThemeService', () => {
  const create = (): ThemeService => {
    TestBed.resetTestingModule();
    return TestBed.inject(ThemeService);
  };

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('style');
  });

  it('starts on Aurora with no inline overrides', () => {
    const t = create();
    expect(t.themeId()).toBe('aurora');
    expect(t.current().id).toBe('aurora');
    expect(prop('--accent')).toBe('');
    expect(t.themes).toBe(ACCENT_THEMES);
    expect(t.choices().map((c) => c.id)).toEqual(FREE);
  });

  it('applies and persists another palette to the root tokens', () => {
    const t = create();
    t.setTheme('ember');
    expect(t.themeId()).toBe('ember');
    expect(prop('--accent')).toBe('#ff9d55');
    expect(prop('--accent-2')).toBe('#ff5d73');
    expect(prop('--accent-3')).toBe('#ffd166');
    expect(JSON.parse(localStorage.getItem('pv:theme:accent')!).data).toBe('ember');
  });

  it('drops the overrides again when going back to Aurora', () => {
    const t = create();
    t.setTheme('verdant');
    t.setTheme('aurora');
    expect(prop('--accent')).toBe('');
    expect(prop('--accent-2')).toBe('');
    expect(prop('--accent-3')).toBe('');
  });

  it('ignores unknown palette ids', () => {
    const t = create();
    t.setTheme('nope');
    expect(t.themeId()).toBe('aurora');
    expect(localStorage.getItem('pv:theme:accent')).toBeNull();
  });

  it('restores the saved palette on startup', () => {
    create().setTheme('sakura');
    const again = create();
    expect(again.current().name).toBe('Sakura');
    expect(prop('--accent')).toBe('#ec8fe6');
  });

  it('falls back to Aurora when the saved id is no longer known', () => {
    localStorage.setItem('pv:theme:accent', JSON.stringify({ v: 1, data: 'retired' }));
    const t = create();
    expect(t.current().id).toBe('aurora');
    expect(prop('--accent')).toBe('');
  });

  describe('colours of the coin shop', () => {
    it('refuses a colour that was not bought', () => {
      const t = create();
      t.setTheme('lagoon');
      expect(t.themeId()).toBe('aurora');
      expect(prop('--accent')).toBe('');
      expect(localStorage.getItem('pv:theme:accent')).toBeNull();
    });

    it('offers and wears a bought one, also after a reload', () => {
      own('lagoon');
      const t = create();
      expect(t.choices().map((c) => c.id)).toEqual([...FREE, 'lagoon']);
      t.setTheme('lagoon');
      expect(prop('--accent')).toBe('#4fe3d0');
      expect(create().themeId()).toBe('lagoon');
    });

    it('falls back to Aurora when a reset took the purchase but kept the choice', () => {
      own('lagoon');
      create().setTheme('lagoon');
      resetProgress(localStorage);
      expect(localStorage.getItem('pv:theme:accent')).not.toBeNull();
      const t = create();
      expect(t.themeId()).toBe('aurora');
      expect(t.current().id).toBe('aurora');
      expect(prop('--accent')).toBe('');
      expect(t.choices().map((c) => c.id)).toEqual(FREE);
    });

    it('follows a purchase and a reset in another tab', () => {
      const t = create();
      own('peach');
      appStore.handleStorageEvent({ key: 'pv:shop:owned' });
      expect(t.choices().map((c) => c.id)).toContain('peach');
      t.setTheme('peach');
      expect(prop('--accent')).toBe('#ffb59e');
      resetProgress(localStorage);
      appStore.handleStorageEvent({ key: 'pv:shop:owned' });
      expect(t.themeId()).toBe('aurora');
      expect(prop('--accent')).toBe('');
    });
  });

  describe('trying a colour on', () => {
    it('shows it without saving, and puts the worn one back', () => {
      const t = create();
      t.setTheme('ember');
      t.preview('moonlight');
      expect(prop('--accent')).toBe('#d7def5');
      expect([t.themeId(), t.previewId()]).toEqual(['ember', 'moonlight']);
      expect(JSON.parse(localStorage.getItem('pv:theme:accent')!).data).toBe('ember');
      expect(create().themeId()).toBe('ember');
      expect(prop('--accent')).toBe('#ff9d55');
    });

    it('ends with null, and with a colour that is chosen', () => {
      const t = create();
      t.preview('peach');
      t.preview(null);
      expect(prop('--accent')).toBe('');
      t.preview('peach');
      t.setTheme('aurora');
      expect(t.previewId()).toBeNull();
      expect(prop('--accent')).toBe('');
    });

    it('stays when another tab buys something else, and ends when it buys this one', () => {
      const t = create();
      t.preview('peach');
      own('lagoon');
      appStore.handleStorageEvent({ key: 'pv:shop:owned' });
      expect(prop('--accent')).toBe('#ffb59e');
      own('peach');
      appStore.handleStorageEvent({ key: 'pv:shop:owned' });
      expect(t.previewId()).toBeNull();
      expect(prop('--accent')).toBe('');
    });
  });

  // Accents are both text on the dark background and the ground under dark button text.
  it.each(ACCENT_THEMES.map((t) => [t.id, t] as const))('is easy to read: %s', (_id, t) => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    for (const accent of [t.accent, t.accent2, t.accent3])
      expect((luminance(accent) + 0.05) / (luminance('#0b0a1f') + 0.05)).toBeGreaterThan(4.5);
  });
});
