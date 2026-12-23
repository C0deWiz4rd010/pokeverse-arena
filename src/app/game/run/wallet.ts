/**
 * The trainer's coin wallet — one balance instead of three unrelated pots. Every mode that
 * pays out meta coins feeds it: Arena gym and gauntlet rewards (`arena:coins`), the coins
 * banked by the best Spire climb of each day (`spire:meta.bankedCoins`), lifetime tournament
 * prizes (`tournaments:stats.prizes`, which — unlike the 30-run history — never shrink) and
 * the daily and milestone rewards of the other modes (`modes:coins.total`).
 *
 * Everything is derived: `total` (ever earned, never lowered) from those sources, `spent` from the
 * purchases of the coin shop (`shop:owned`) and `balance` from both, so no counter can drift.
 */
import type { KeyValueStore } from '../../core/storage/envelope-store';
import { asCount } from '../../core/storage/guards';
import { EMPTY_LEDGER, MODES_COINS_KEY, asLedger } from '../modes/rewards';
import { SHOP_OWNED_KEY, readOwned, spentOn } from '../shop/owned';
import { loadMeta } from '../spire/meta';
import { loadLifetime } from '../tournament/history';

export interface WalletSources {
  readonly arena: number;
  readonly spire: number;
  readonly tournaments: number;
  readonly modes: number;
}

export interface Wallet extends WalletSources {
  /** Everything ever earned. */
  readonly total: number;
  /** Coins spent in the coin shop. */
  readonly spent: number;
  /** What is left to spend. */
  readonly balance: number;
}

/** Storage key of the Arena's coin counter. */
export const ARENA_COINS_KEY = 'arena:coins';

/** Every storage key the wallet is made of (to follow changes from another tab). */
export const WALLET_KEYS = [
  ARENA_COINS_KEY,
  'spire:meta',
  'tournaments:stats',
  MODES_COINS_KEY,
  SHOP_OWNED_KEY,
] as const;

/** Combine the per-mode earnings and the coins spent into one wallet. */
export function walletOf(sources: WalletSources, spentCoins = 0): Wallet {
  const clean = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  const arena = clean(sources.arena);
  const spire = clean(sources.spire);
  const tournaments = clean(sources.tournaments);
  const modes = clean(sources.modes);
  const total = arena + spire + tournaments + modes;
  const spent = clean(spentCoins);
  return {
    arena,
    spire,
    tournaments,
    modes,
    total,
    spent,
    balance: Math.max(0, total - spent),
  };
}

/** Read the wallet from storage (every source validated). */
export function readWallet(store: Pick<KeyValueStore, 'read'>): Wallet {
  return walletOf(
    {
      arena: store.read<number>(ARENA_COINS_KEY, 0, asCount),
      spire: loadMeta().bankedCoins,
      tournaments: loadLifetime().prizes,
      modes: store.read(MODES_COINS_KEY, EMPTY_LEDGER, asLedger).total,
    },
    spentOn(readOwned(store)),
  );
}
