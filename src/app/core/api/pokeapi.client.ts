import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { CacheService } from '../cache/cache.service';
import { endpoints, type ResourceId } from './pokeapi-endpoints';
import { Semaphore, backoffDelay, isRetryableStatus } from './request-pool';
import type {
  AbilityDto,
  BerryFlavorDto,
  EvolutionChainDto,
  GenerationDto,
  MoveDto,
  NamedApiResourceList,
  NatureDto,
  PokemonDto,
  PokemonSpeciesDto,
  TypeDto,
} from '../dto/pokeapi.dto';

/** At most this many requests hit PokeAPI at once (fair-use friendly, keeps the main thread calm). */
const MAX_CONCURRENT = 6;
const MAX_RETRIES = 2;
const REQUEST_TIMEOUT_MS = 15_000;
const NOT_FOUND_TTL_MS = 60_000;
const MAX_NOT_FOUND = 200;
/** Longest server-requested pause we honour before retrying. */
const MAX_RETRY_AFTER_MS = 10_000;
const API_ORIGIN = 'https://pokeapi.co/';

/** The `Retry-After` header of a 429/503 in ms (seconds or HTTP date), capped; else undefined. */
export function retryAfterMs(err: unknown, now = Date.now()): number | undefined {
  if (!(err instanceof HttpErrorResponse) || (err.status !== 429 && err.status !== 503))
    return undefined;
  const raw = err.headers?.get('Retry-After');
  if (!raw) return undefined;
  const seconds = Number(raw);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(raw) - now;
  if (!Number.isFinite(ms)) return undefined;
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, ms));
}

/**
 * Typed, cache-first PokeAPI REST v2 client.
 *
 * Every request checks {@link CacheService} (memory + IndexedDB) before hitting
 * the network. In-flight requests for the same URL are de-duplicated so a burst
 * of components asking for the same resource only triggers one fetch. Network
 * requests are throttled ({@link MAX_CONCURRENT}) and retried with jittered
 * backoff on transient failures (offline blips, 429, 5xx, timeouts). An expired cache entry
 * is refetched, but still served when the network cannot answer.
 */
@Injectable({ providedIn: 'root' })
export class PokeApiClient {
  private readonly http = inject(HttpClient);
  private readonly cache = inject(CacheService);
  private readonly inFlight = new Map<string, Promise<unknown>>();
  private readonly pool = new Semaphore(MAX_CONCURRENT);
  /** URL → expiry of a remembered 404, so repeated lookups of a missing id skip the network. */
  private readonly notFound = new Map<string, number>();

  /** Generic cache-first GET. */
  get<T>(url: string, ttlMs?: number): Promise<T> {
    // Register the in-flight promise synchronously so callers that race the
    // cache lookup still share one request.
    const existing = this.inFlight.get(url) as Promise<T> | undefined;
    if (existing) return existing;

    const request = this.load<T>(url, ttlMs).finally(() => this.inFlight.delete(url));
    this.inFlight.set(url, request);
    return request;
  }

  private async load<T>(url: string, ttlMs?: number): Promise<T> {
    const cached = await this.cache.get<T>(url);
    if (cached !== undefined) return cached;

    const missing = this.notFound.get(url);
    if (missing !== undefined) {
      if (missing > Date.now()) {
        // Callers expect the same HttpErrorResponse a real 404 produces.
        // eslint-disable-next-line @typescript-eslint/only-throw-error
        throw new HttpErrorResponse({ status: 404, url });
      }
      this.notFound.delete(url);
    }

    // Known to be offline: don't make the caller sit through the retries first.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offline = await this.cache.getStale<T>(url);
      if (offline !== undefined) return offline;
    }

    try {
      const data = await this.fetchWithRetry<T>(url);
      // The cache write is off the critical path; a failed write only costs a refetch later.
      void this.cache.set(url, data, ttlMs).catch(() => undefined);
      return data;
    } catch (err) {
      const status = err instanceof HttpErrorResponse ? err.status : undefined;
      if (status === 404) this.rememberNotFound(url);
      // 200 = an unreadable answer (captive portal). A real "no" (404 …) is not papered over.
      else if (status === 200 || isRetryableStatus(status)) {
        const stale = await this.cache.getStale<T>(url);
        if (stale !== undefined) return stale;
      }
      throw err;
    }
  }

  /**
   * Each attempt takes a pool slot only while it is on the wire — a request waiting out its
   * backoff must not block the other five. A 429/503 `Retry-After` is honoured (capped).
   */
  private async fetchWithRetry<T>(url: string): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.pool.run(() =>
          firstValueFrom(this.http.get<T>(url).pipe(timeout(REQUEST_TIMEOUT_MS))),
        );
      } catch (err) {
        const status = err instanceof HttpErrorResponse ? err.status : undefined; // timeout → undefined
        if (attempt >= MAX_RETRIES || !isRetryableStatus(status)) throw err;
        const wait = retryAfterMs(err) ?? backoffDelay(attempt);
        await new Promise((r) => setTimeout(r, wait));
      }
    }
  }

  /** Remember a 404 for a minute; the map is pruned so a long session can't grow it forever. */
  private rememberNotFound(url: string): void {
    const now = Date.now();
    if (this.notFound.size >= MAX_NOT_FOUND) {
      for (const [key, until] of this.notFound) if (until <= now) this.notFound.delete(key);
      // Still full: drop the oldest entry (Map iterates in insertion order).
      if (this.notFound.size >= MAX_NOT_FOUND) {
        const oldest = this.notFound.keys().next().value;
        if (oldest !== undefined) this.notFound.delete(oldest);
      }
    }
    this.notFound.set(url, now + NOT_FOUND_TTL_MS);
  }

  pokemonList(limit = 60, offset = 0): Promise<NamedApiResourceList> {
    return this.get(endpoints.pokemonList(limit, offset));
  }

  pokemon(id: ResourceId): Promise<PokemonDto> {
    return this.get(endpoints.pokemon(id));
  }

  species(id: ResourceId): Promise<PokemonSpeciesDto> {
    return this.get(endpoints.pokemonSpecies(id));
  }

  evolutionChain(id: ResourceId): Promise<EvolutionChainDto> {
    return this.get(endpoints.evolutionChain(id));
  }

  type(id: ResourceId): Promise<TypeDto> {
    return this.get(endpoints.type(id));
  }

  typeList(): Promise<NamedApiResourceList> {
    return this.get(endpoints.typeList());
  }

  move(id: ResourceId): Promise<MoveDto> {
    return this.get(endpoints.move(id));
  }

  ability(id: ResourceId): Promise<AbilityDto> {
    return this.get(endpoints.ability(id));
  }

  nature(id: ResourceId): Promise<NatureDto> {
    return this.get(endpoints.nature(id));
  }

  natureList(): Promise<NamedApiResourceList> {
    return this.get(endpoints.natureList());
  }

  generation(id: ResourceId): Promise<GenerationDto> {
    return this.get(endpoints.generation(id));
  }

  generationList(): Promise<NamedApiResourceList> {
    return this.get(endpoints.generationList());
  }

  berryFlavor(id: ResourceId): Promise<BerryFlavorDto> {
    return this.get(endpoints.berryFlavor(id));
  }

  /** Follows a `url` field from an API response; only PokeAPI itself is allowed. */
  byUrl<T>(url: string): Promise<T> {
    if (!url.startsWith(API_ORIGIN))
      return Promise.reject(new Error(`Refusing non-PokeAPI url: ${url}`));
    return this.get<T>(url);
  }
}
