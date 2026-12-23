import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DaybookAssets } from './daybook-assets';
import { loaders } from './daybook.testing';

describe('DaybookAssets', () => {
  let stubs: ReturnType<typeof loaders>;
  let revoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubs = loaders();
    let n = 0;
    revoke = vi.fn();
    URL.createObjectURL = vi.fn(() => `blob:${n++}`);
    URL.revokeObjectURL = revoke as typeof URL.revokeObjectURL;
    TestBed.configureTestingModule({ providers: [DaybookAssets, ...stubs.providers] });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('loads the texts of both languages it is asked for, and no other', async () => {
    const assets = TestBed.inject(DaybookAssets);
    const data = await assets.load('de', 'en');
    expect(Object.keys(data!.flavor).sort()).toEqual(['de', 'en']);
    expect(data!.genus).not.toBe(data!.flavor.de);
    const only = await assets.load('en', 'en');
    expect(Object.keys(only!.flavor)).toEqual(['en']);
    expect(() => only!.redactor('de')).toThrow();
    expect(stubs.texts).toHaveBeenCalledTimes(2);
  });

  it('reports missing data without another language and tries again', async () => {
    stubs.texts.mockRejectedValueOnce(new Error('offline'));
    const assets = TestBed.inject(DaybookAssets);
    expect(await assets.load('de', 'de')).toBeNull();
    expect(assets.data()).toBeNull();
    expect(await assets.load('de', 'de')).not.toBeNull();
    expect(stubs.texts.mock.calls.map(([lang]) => lang)).toEqual(['de', 'de']);
  });

  it('fetches media once and frees the blob URLs when the page goes', async () => {
    const fetched = vi.fn(() => Promise.resolve(new Response('x')));
    vi.stubGlobal('fetch', fetched);
    const assets = TestBed.inject(DaybookAssets);
    const art = assets.art(6);
    expect(art()).toBeUndefined();
    expect(assets.art(6)).toBe(art);
    await vi.waitFor(() => expect(art()).toBe('blob:0'));
    expect(fetched).toHaveBeenCalledTimes(1);
    TestBed.resetTestingModule();
    expect(revoke).toHaveBeenCalledWith('blob:0');
  });

  it('gives null for media that cannot be had, and asks again', async () => {
    const fetched = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetched);
    const assets = TestBed.inject(DaybookAssets);
    const cry = assets.cry(6);
    await vi.waitFor(() => expect(cry()).toBeNull());
    assets.cry(6);
    expect(fetched).toHaveBeenCalledTimes(2);
  });
});
