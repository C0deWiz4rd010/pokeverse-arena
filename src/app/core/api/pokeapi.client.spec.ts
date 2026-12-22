import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CacheService } from '../cache/cache.service';
import { PokeApiClient, retryAfterMs } from './pokeapi.client';

describe('PokeApiClient', () => {
  const store = new Map<string, unknown>();
  /** Rows that are expired but still stored. */
  const stale = new Map<string, unknown>();
  const http = { get: vi.fn() };

  beforeEach(() => {
    store.clear();
    stale.clear();
    http.get.mockReset();
    vi.spyOn(Math, 'random').mockReturnValue(0); // zero backoff delay
    TestBed.configureTestingModule({
      providers: [
        { provide: HttpClient, useValue: http },
        {
          provide: CacheService,
          useValue: {
            get: async (k: string) => store.get(k),
            getStale: async (k: string) => stale.get(k) ?? store.get(k),
            set: async (k: string, v: unknown) => void store.set(k, v),
          },
        },
      ],
    });
  });

  const err = (status: number) => throwError(() => new HttpErrorResponse({ status }));

  it.each([0, 429, 503])('serves the expired copy when the network fails (%i)', async (status) => {
    stale.set('https://x/s', { old: true });
    http.get.mockReturnValue(err(status));
    expect(await TestBed.inject(PokeApiClient).get('https://x/s')).toEqual({ old: true });
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('serves the expired copy at once when the browser is offline', async () => {
    stale.set('https://x/s', 1);
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    expect(await TestBed.inject(PokeApiClient).get('https://x/s')).toBe(1);
    expect(http.get).not.toHaveBeenCalled();
    online.mockRestore();
  });

  it('refetches an expired entry when the network works', async () => {
    stale.set('https://x/s', 'old');
    http.get.mockReturnValue(of('new'));
    expect(await TestBed.inject(PokeApiClient).get('https://x/s')).toBe('new');
  });

  it('does not hide a real 404 behind a stale copy', async () => {
    stale.set('https://x/s', 'old');
    http.get.mockReturnValue(err(404));
    await expect(TestBed.inject(PokeApiClient).get('https://x/s')).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
  });

  it('retries transient failures and then succeeds', async () => {
    http.get
      .mockReturnValueOnce(err(503))
      .mockReturnValueOnce(err(0))
      .mockReturnValueOnce(of({ ok: 1 }));
    const data = await TestBed.inject(PokeApiClient).get<{ ok: number }>('https://x/a');
    expect(data).toEqual({ ok: 1 });
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('does not retry a 404', async () => {
    http.get.mockReturnValue(err(404));
    await expect(TestBed.inject(PokeApiClient).get('https://x/missing')).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('gives up after the retry budget', async () => {
    http.get.mockReturnValue(err(500));
    await expect(TestBed.inject(PokeApiClient).get('https://x/down')).rejects.toBeInstanceOf(
      HttpErrorResponse,
    );
    expect(http.get).toHaveBeenCalledTimes(3);
  });

  it('de-duplicates concurrent requests and serves repeats from cache', async () => {
    http.get.mockReturnValue(of({ n: 1 }));
    const c = TestBed.inject(PokeApiClient);
    const [a, b] = await Promise.all([c.get('https://x/d'), c.get('https://x/d')]);
    expect(a).toBe(b);
    await c.get('https://x/d');
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('remembers a 404 so a repeat lookup skips the network', async () => {
    http.get.mockReturnValue(err(404));
    const c = TestBed.inject(PokeApiClient);
    await expect(c.get('https://x/gone')).rejects.toBeInstanceOf(HttpErrorResponse);
    await expect(c.get('https://x/gone')).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(http.get).toHaveBeenCalledTimes(1);
  });

  it('byUrl refuses hosts other than PokeAPI', async () => {
    await expect(TestBed.inject(PokeApiClient).byUrl('https://evil.example/x')).rejects.toThrow();
    expect(http.get).not.toHaveBeenCalled();
  });

  it('asks the network again once a remembered 404 has expired', async () => {
    http.get.mockReturnValue(err(404));
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const c = TestBed.inject(PokeApiClient);
    await expect(c.get('https://x/gone')).rejects.toBeInstanceOf(HttpErrorResponse);
    now.mockReturnValue(1_000_000 + 61_000);
    await expect(c.get('https://x/gone')).rejects.toBeInstanceOf(HttpErrorResponse);
    expect(http.get).toHaveBeenCalledTimes(2);
    now.mockRestore();
  });
});

describe('retryAfterMs', () => {
  const withHeader = (status: number, value?: string) =>
    new HttpErrorResponse({
      status,
      headers: new HttpHeaders(value === undefined ? {} : { 'Retry-After': value }),
    });

  it('reads seconds and HTTP dates on 429/503, capped at 10 s', () => {
    expect(retryAfterMs(withHeader(429, '2'))).toBe(2000);
    expect(retryAfterMs(withHeader(503, '120'))).toBe(10_000);
    const now = Date.parse('2026-12-04T10:00:00Z');
    expect(retryAfterMs(withHeader(503, 'Fri, 04 Dec 2026 10:00:03 GMT'), now)).toBe(3000);
  });

  it('ignores other statuses, missing or garbage headers', () => {
    expect(retryAfterMs(withHeader(500, '2'))).toBeUndefined();
    expect(retryAfterMs(withHeader(429))).toBeUndefined();
    expect(retryAfterMs(withHeader(429, 'soon'))).toBeUndefined();
    expect(retryAfterMs(new Error('x'))).toBeUndefined();
  });
});
