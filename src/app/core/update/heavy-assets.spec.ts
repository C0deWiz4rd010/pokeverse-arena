import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HeavyAssetPolicy,
  MIN_HEAVY_MEMORY_GB,
  allowAnimatedSprites,
  allowDecorPictures,
  allowHeavyFx,
  isFrugalConnection,
  isLeanDevice,
  readDeviceHints,
  shouldPreload,
} from './heavy-assets';

describe('heavy-asset policy', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('isFrugalConnection / shouldPreload', () => {
    it('treats Data Saver, 2g and slow-2g as frugal', () => {
      expect(isFrugalConnection({ saveData: true, effectiveType: '4g' })).toBe(true);
      expect(isFrugalConnection({ effectiveType: '2g' })).toBe(true);
      expect(isFrugalConnection({ effectiveType: 'slow-2g' })).toBe(true);
      expect(isFrugalConnection({ effectiveType: '3g' })).toBe(false);
      expect(isFrugalConnection({})).toBe(false);
    });

    it('preloads on unknown or healthy connections only', () => {
      expect(shouldPreload(undefined)).toBe(true);
      expect(shouldPreload({ effectiveType: '4g' })).toBe(true);
      expect(shouldPreload({ saveData: true })).toBe(false);
      expect(shouldPreload({ effectiveType: 'slow-2g' })).toBe(false);
    });
  });

  describe('allowHeavyFx', () => {
    it('allows a capable device with no hints', () => {
      expect(allowHeavyFx({})).toBe(true);
      expect(allowHeavyFx({ deviceMemory: MIN_HEAVY_MEMORY_GB, effectiveType: '4g' })).toBe(true);
    });

    it('refuses reduced motion, Data Saver, 2G and low memory', () => {
      expect(allowHeavyFx({ reducedMotion: true })).toBe(false);
      expect(allowHeavyFx({ saveData: true })).toBe(false);
      expect(allowHeavyFx({ effectiveType: '2g' })).toBe(false);
      expect(allowHeavyFx({ deviceMemory: 2 })).toBe(false);
    });
  });

  describe('allowAnimatedSprites', () => {
    it('only cares about motion and the connection, not memory', () => {
      expect(allowAnimatedSprites({ deviceMemory: 1 })).toBe(true);
      expect(allowAnimatedSprites({ reducedMotion: true })).toBe(false);
      expect(allowAnimatedSprites({ effectiveType: 'slow-2g' })).toBe(false);
    });
  });

  describe('allowDecorPictures', () => {
    it('only cares about the connection', () => {
      expect(allowDecorPictures({ deviceMemory: 1, reducedMotion: true })).toBe(true);
      expect(allowDecorPictures({ saveData: true })).toBe(false);
      expect(allowDecorPictures({ effectiveType: '2g' })).toBe(false);
    });
  });

  describe('isLeanDevice', () => {
    it('flags few cores or little memory', () => {
      expect(isLeanDevice({})).toBe(false);
      expect(isLeanDevice({ hardwareConcurrency: 4 })).toBe(true);
      expect(isLeanDevice({ deviceMemory: 4 })).toBe(true);
      expect(isLeanDevice({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
    });
  });

  describe('readDeviceHints', () => {
    it('reads reduced motion from matchMedia', () => {
      vi.stubGlobal('matchMedia', vi.fn().mockReturnValue({ matches: true }));
      expect(readDeviceHints().reducedMotion).toBe(true);
      expect(allowHeavyFx()).toBe(false);
      expect(new HeavyAssetPolicy().heavyFx()).toBe(false);
      expect(new HeavyAssetPolicy().animatedSprites()).toBe(false);
      expect(new HeavyAssetPolicy().decorPictures()).toBe(true);
    });

    it('reports no reduced motion without matchMedia', () => {
      vi.stubGlobal('matchMedia', undefined);
      expect(readDeviceHints().reducedMotion).toBe(false);
    });
  });
});
