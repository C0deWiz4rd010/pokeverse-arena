import { Injectable } from '@angular/core';

/**
 * One policy for every heavy, purely decorative download or GPU scene (the PixiJS battle
 * effects, the Three.js home hero, animated sprite GIFs) and for route preloading. Before this
 * lived in one place, three different checks disagreed about Data Saver, 2G and low memory.
 */

/** The browser hints the rules read. Every field is optional: older browsers expose none. */
export interface DeviceHints {
  /** The user turned on Data Saver (`navigator.connection.saveData`). */
  readonly saveData?: boolean;
  /** `navigator.connection.effectiveType`: 'slow-2g' | '2g' | '3g' | '4g'. */
  readonly effectiveType?: string;
  /** `navigator.deviceMemory` in GB (rounded down by the browser, capped at 8). */
  readonly deviceMemory?: number;
  /** `navigator.hardwareConcurrency` (logical CPU cores). */
  readonly hardwareConcurrency?: number;
  /** The OS asks for reduced motion. */
  readonly reducedMotion?: boolean;
}

/** The slice of the Network Information API the rules need. */
export interface NetworkInformationLike {
  readonly saveData?: boolean;
  readonly effectiveType?: string;
}

/** Devices with less memory than this (GB) skip decorative GPU scenes. */
export const MIN_HEAVY_MEMORY_GB = 4;

/** Read the current hints from the browser (empty outside a browser). */
export function readDeviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & {
    connection?: NetworkInformationLike;
    deviceMemory?: number;
  };
  return {
    saveData: nav.connection?.saveData,
    effectiveType: nav.connection?.effectiveType,
    deviceMemory: nav.deviceMemory,
    hardwareConcurrency: nav.hardwareConcurrency,
    reducedMotion:
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches === true,
  };
}

/** Data Saver is on, or the connection is 2G / slow-2G. */
export function isFrugalConnection(conn: NetworkInformationLike): boolean {
  return !!conn.saveData || /(^|-)2g$/.test(conn.effectiveType ?? '');
}

/** Respect Data Saver and slow connections: never spend someone's data on guesses. */
export function shouldPreload(conn: NetworkInformationLike | undefined): boolean {
  return !conn || !isFrugalConnection(conn);
}

/**
 * Decorative GPU effects (PixiJS battle FX, the Three.js hero): not with reduced motion, not on
 * Data Saver or 2G, and not on devices with under {@link MIN_HEAVY_MEMORY_GB} GB of memory.
 */
export function allowHeavyFx(hints: DeviceHints = readDeviceHints()): boolean {
  if (hints.reducedMotion || isFrugalConnection(hints)) return false;
  return hints.deviceMemory === undefined || hints.deviceMemory >= MIN_HEAVY_MEMORY_GB;
}

/** Animated sprite GIFs: not with reduced motion, not on Data Saver or 2G. */
export function allowAnimatedSprites(hints: DeviceHints = readDeviceHints()): boolean {
  return !hints.reducedMotion && !isFrugalConnection(hints);
}

/** Pictures that are only decoration, such as bought battle backgrounds: not on Data Saver or 2G. */
export function allowDecorPictures(hints: DeviceHints = readDeviceHints()): boolean {
  return !isFrugalConnection(hints);
}

/** A modest device (4 cores or fewer, or 4 GB or less): render heavy scenes at lower quality. */
export function isLeanDevice(hints: DeviceHints = readDeviceHints()): boolean {
  return (hints.hardwareConcurrency ?? 8) <= 4 || (hints.deviceMemory ?? 8) <= 4;
}

/** Injectable face of the policy, so components (and their tests) can swap it. */
@Injectable({ providedIn: 'root' })
export class HeavyAssetPolicy {
  /** See {@link allowHeavyFx}. */
  heavyFx(): boolean {
    return allowHeavyFx();
  }

  /** See {@link allowAnimatedSprites}. */
  animatedSprites(): boolean {
    return allowAnimatedSprites();
  }

  /** See {@link allowDecorPictures}. */
  decorPictures(): boolean {
    return allowDecorPictures();
  }

  /** See {@link isLeanDevice}. */
  lean(): boolean {
    return isLeanDevice();
  }
}
