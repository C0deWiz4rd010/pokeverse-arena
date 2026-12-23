/**
 * The trainer's coin wallet — one balance instead of three unrelated pots. Every mode that
 * pays out meta coins feeds it: Arena gym and gauntlet rewards (`arena:coins`), the coins
 * banked by the best Spire climb of each day (`spire:meta.bankedCoins`), lifetime tournament
 * prizes (`tournaments:stats.prizes`, which — unlike the 30-run history — never shrink) and
 * the daily and milestone rewards of the other modes (`modes:coins.total`).
 *
 * The balance is derived from those sources, so nothing has to be migrated and no source can
 * drift from the total. The spending side (a cross-mode shop) comes later; when it does, a
 * `spent` counter is subtracted here.
 */
import type { KeyValueStore } from '../../core/storage/envelope-store';
import { asCount } from '../../core/storage/guards';
import { EMPTY_LEDGER, MODES_COINS_KEY, asLedger } from '../modes/rewards';
import { loadMeta } from '../spire/meta';
import { loadLifetime } from '../tournament/history';

export interface WalletSources {
  readonly arena: number;
  readonly spire: number;
  readonly tournaments: number;
  readonly modes: number;
}

export interface Wallet extends WalletSources {
  readonly total: number;
}

/** Storage key of the Arena's coin counter. */
export const ARENA_COINS_KEY = 'arena:coins';

/** Combine the per-mode earnings into one wallet. */
export function walletOf(sources: WalletSources): Wallet {
  const clean = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const arena = clean(sources.arena);
  const spire = clean(sources.spire);
  const tournaments = clean(sources.tournaments);
  const modes = clean(sources.modes);
  return { arena, spire, tournaments, modes, total: arena + spire + tournaments + modes };
}

/** Read the wallet from storage (every source validated). */
export function readWallet(store: Pick<KeyValueStore, 'read'>): Wallet {
  return walletOf({
    arena: store.read<number>(ARENA_COINS_KEY, 0, asCount),
    spire: loadMeta().bankedCoins,
    tournaments: loadLifetime().prizes,
    modes: store.read(MODES_COINS_KEY, EMPTY_LEDGER, asLedger).total,
  });
}
