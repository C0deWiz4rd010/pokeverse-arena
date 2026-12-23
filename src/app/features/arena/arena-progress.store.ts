import { Injectable, inject, signal } from '@angular/core';
import { SaveService } from '../../core/storage/save.service';
import { isSameLedgerDay } from '../../game/modes/rewards';
import { isPokemonType, type PokemonType } from '../../core/utils/type-chart';

const BADGE_KEY = 'arena:badges';
const CHAMP_KEY = 'arena:champion';
const COINS_KEY = 'arena:coins';
const STARS_KEY = 'arena:stars';
/** Per gym: the UTC day of the last paid rematch ('' = only the first win was paid). */
const GYM_PAID_KEY = 'arena:gym-paid';

/** What a gym win pays: in full once, reduced once a day after that, then nothing. */
export type GymPayout = 'first' | 'rematch' | 'none';

/**
 * Persisted Arena progress: badges, champion flag, coins and best star rating per gym.
 * Stored through {@link SaveService} (the old raw `arena:*` keys are imported once).
 */
@Injectable({ providedIn: 'root' })
export class ArenaProgressStore {
  private readonly save = inject(SaveService);

  readonly badges = signal<ReadonlySet<PokemonType>>(this.restoreBadges());
  readonly isChampion = signal<boolean>(this.restoreChampion());
  readonly coins = signal<number>(this.restoreCoins());
  readonly stars = signal<Readonly<Record<string, number>>>(this.restoreStars());

  /** Keys whose last write failed: memory is then ahead of storage. */
  private readonly unsaved = new Set<string>();
  private gymPaid: Readonly<Record<string, string>> = {};

  constructor() {
    // Another tab played: adopt its progress.
    this.save.onExternalChange(BADGE_KEY, () => this.badges.set(this.restoreBadges()));
    this.save.onExternalChange(CHAMP_KEY, () => this.isChampion.set(this.restoreChampion()));
    this.save.onExternalChange(COINS_KEY, () => this.coins.set(this.restoreCoins()));
    this.save.onExternalChange(STARS_KEY, () => this.stars.set(this.restoreStars()));
  }

  hasBadge(type: PokemonType): boolean {
    return this.badges().has(type);
  }

  starsFor(type: PokemonType): number {
    return this.stars()[type] ?? 0;
  }

  /** Earn the badge of `type` (no-op when already owned). */
  awardBadge(type: PokemonType): void {
    const next = new Set(this.latest(BADGE_KEY, this.badges, () => this.restoreBadges()));
    const isNew = !next.has(type);
    next.add(type);
    this.badges.set(next);
    if (isNew) this.persist(BADGE_KEY, [...next]);
  }

  /** Crown the player Champion. */
  crown(): void {
    this.isChampion.set(true);
    this.persist(CHAMP_KEY, true);
  }

  addCoins(n: number): void {
    if (n <= 0) return;
    const next = this.latest(COINS_KEY, this.coins, () => this.restoreCoins()) + n;
    this.coins.set(next);
    this.persist(COINS_KEY, next);
  }

  /** Remember a star rating when it beats the previous best. */
  recordStars(type: PokemonType, stars: number): void {
    const current = this.latest(STARS_KEY, this.stars, () => this.restoreStars());
    const isBest = stars > (current[type] ?? 0);
    const next = isBest ? { ...current, [type]: stars } : current;
    this.stars.set(next);
    if (isBest) this.persist(STARS_KEY, next);
  }

  /**
   * Book the coin reward of a gym win on `day`; call before awarding the badge. The record
   * survives {@link reset}, so wiping the badges does not pay the first win again.
   */
  claimGymPayout(type: PokemonType, day: string): GymPayout {
    const paid = this.latest(
      GYM_PAID_KEY,
      () => this.gymPaid,
      () => this.restoreGymPaid(),
    );
    const last = paid[type];
    const payout: GymPayout =
      last === undefined && !this.hasBadge(type)
        ? 'first'
        : isSameLedgerDay(last || null, day)
          ? 'none'
          : 'rematch';
    if (payout !== 'none') {
      this.gymPaid = { ...paid, [type]: payout === 'first' ? '' : day };
      this.persist(GYM_PAID_KEY, this.gymPaid);
    }
    return payout;
  }

  /** Forget badges, champion flag and stars (coins are kept). */
  reset(): void {
    this.badges.set(new Set());
    this.persist(BADGE_KEY, []);
    this.isChampion.set(false);
    this.stars.set({});
    this.save.remove(CHAMP_KEY);
    this.save.remove(STARS_KEY);
    this.unsaved.delete(CHAMP_KEY);
    this.unsaved.delete(STARS_KEY);
  }

  /**
   * The value to build a change on: what storage holds now, as another tab may have written
   * it — or memory, when our own last write did not get through.
   */
  private latest<T>(key: string, inMemory: () => T, stored: () => T): T {
    return this.unsaved.has(key) ? inMemory() : stored();
  }

  private persist(key: string, value: unknown): void {
    if (this.save.write(key, value)) this.unsaved.delete(key);
    else this.unsaved.add(key);
  }

  private restoreGymPaid(): Readonly<Record<string, string>> {
    const raw = this.save.read<unknown>(GYM_PAID_KEY, {});
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, string>)
      : {};
  }

  private restoreChampion(): boolean {
    return this.save.read<boolean>(CHAMP_KEY, false) === true;
  }

  private restoreBadges(): ReadonlySet<PokemonType> {
    const list = this.save.read<unknown>(BADGE_KEY, []);
    return new Set(Array.isArray(list) ? list.filter(isPokemonType) : []);
  }

  private restoreCoins(): number {
    const n = this.save.read<unknown>(COINS_KEY, 0);
    return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0;
  }

  private restoreStars(): Record<string, number> {
    const raw = this.save.read<unknown>(STARS_KEY, {});
    return raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, number>)
      : {};
  }
}
