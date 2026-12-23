import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_VERSION } from '../../core/version';
import { unseenNotes } from '../../game/news/whats-new';
import { NOTES } from './notes';
import { SEEN_KEY } from './seen';
import { WhatsNewCardComponent } from './whats-new-card';

describe('WhatsNewCardComponent', () => {
  let fixture: ComponentFixture<WhatsNewCardComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const lines = () => [...root().querySelectorAll('li')].map((li) => li.textContent?.trim());

  async function mount(): Promise<void> {
    fixture = TestBed.createComponent(WhatsNewCardComponent);
    await fixture.whenStable();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: 'settings', children: [] }])],
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('shows nothing to a new player and remembers the version', async () => {
    await mount();
    expect(root().querySelector('section')).toBeNull();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
  });

  it('shows the unseen notes and leaves the key alone until the player answers', async () => {
    localStorage.setItem(SEEN_KEY, '3.3.0');
    await mount();
    expect(lines()).toEqual(unseenNotes(NOTES, '3.3.0', APP_VERSION).flatMap((n) => n.en));
    expect(localStorage.getItem(SEEN_KEY)).toBe('3.3.0');
  });

  it('closes on "Got it" for good', async () => {
    localStorage.setItem(SEEN_KEY, '3.3.0');
    await mount();
    root().querySelector<HTMLButtonElement>('.got')!.click();
    await fixture.whenStable();
    expect(root().querySelector('section')).toBeNull();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
  });

  it('links to the full list and counts that as read', async () => {
    localStorage.setItem(SEEN_KEY, '3.3.0');
    await mount();
    const all = root().querySelector<HTMLAnchorElement>('.all')!;
    expect(all.getAttribute('href')).toBe('/settings#whats-new');
    all.click();
    expect(localStorage.getItem(SEEN_KEY)).toBe(APP_VERSION);
  });

  it.each(['.got', '.all'])('stays away for the session when %s cannot be stored', async (sel) => {
    localStorage.setItem(SEEN_KEY, '3.3.0');
    await mount();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    root().querySelector<HTMLElement>(sel)!.click();
    await fixture.whenStable();
    fixture.destroy();
    await mount(); // Home is opened again
    expect(localStorage.getItem(SEEN_KEY)).toBe('3.3.0');
    expect(root().querySelector('section')).toBeNull();
  });

  it('does not overwrite a newer seen version', async () => {
    localStorage.setItem(SEEN_KEY, '99.0.0');
    await mount();
    expect(root().querySelector('section')).toBeNull();
    expect(localStorage.getItem(SEEN_KEY)).toBe('99.0.0');
  });
});
