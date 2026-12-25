import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveService } from '../storage/save.service';
import { CAUGHT_KEY, CollectionService, SHINY_KEY } from './collection.service';

describe('CollectionService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  const svc = () => TestBed.inject(CollectionService);
  const save = () => TestBed.inject(SaveService);

  it('reads the saved living dex', () => {
    localStorage.setItem('pv:world:caught', JSON.stringify({ v: 1, data: [1, 4, 25] }));
    localStorage.setItem('pv:world:shiny', JSON.stringify({ v: 1, data: [25] }));
    expect([...svc().caught()]).toEqual([1, 4, 25]);
    expect(svc().caughtCount()).toBe(3);
    expect(svc().isShiny(25)).toBe(true);
    expect(svc().isCaught(7)).toBe(false);
  });

  it('registers new catches once and persists them', () => {
    const c = svc();
    expect(c.register(25, { source: 'odyssey' })).toBe(true);
    expect(c.register(25)).toBe(false);
    expect(c.register(133, { shiny: true, source: 'spire' })).toBe(true);
    expect(save().read<number[]>(CAUGHT_KEY, [])).toEqual([25, 133]);
    expect(save().read<number[]>(SHINY_KEY, [])).toEqual([133]);
    expect(c.isCaught(133)).toBe(true);
  });

  it('ignores fusions, forms and nonsense ids', () => {
    const c = svc();
    expect(c.register(10034)).toBe(false);
    expect(c.register(0)).toBe(false);
    expect(c.register(2.5)).toBe(false);
    expect(c.caughtCount()).toBe(0);
  });

  it('picks up catches another part of the app wrote directly to the save', () => {
    const c = svc();
    expect(c.caughtCount()).toBe(0);
    save().write(CAUGHT_KEY, [1, 2]);
    c.refresh();
    expect([...c.caught()]).toEqual([1, 2]);
  });

  it('never drops a catch written elsewhere when registering', () => {
    const c = svc();
    save().write(CAUGHT_KEY, [1]);
    c.register(4);
    expect(save().read<number[]>(CAUGHT_KEY, [])).toEqual([1, 4]);
  });
  it('keeps a catch whose write failed and saves it with the next one', () => {
    const c = svc();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    c.register(25);
    c.refresh();
    expect(c.isCaught(25)).toBe(true);
    full.mockRestore();
    c.register(4);
    expect(c.isCaught(25)).toBe(true);
    expect(save().read<number[]>(CAUGHT_KEY, [])).toEqual([25, 4]);
  });

  it('saves a refused catch when the same one is registered again', () => {
    const c = svc();
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    c.register(25, { shiny: true });
    expect(c.isSaved(25)).toBe(false);
    full.mockRestore();
    // Known already, so not new; but now it is written.
    expect(c.register(25, { shiny: true })).toBe(false);
    expect(c.isSaved(25)).toBe(true);
    expect(save().read<number[]>(CAUGHT_KEY, [])).toEqual([25]);
    expect(save().read<number[]>(SHINY_KEY, [])).toEqual([25]);
  });
});
