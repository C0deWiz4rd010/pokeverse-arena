/** Fingerprint of a world, to compare two runs. */
import type { World } from './layout';

const FNV_START = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

/**
 * FNV-1a over the bytes of all numbers, 8 hex digits. The bytes are taken by value, lowest first,
 * so the order of bytes in memory does not matter.
 */
export function hashWorld(w: World): string {
  const { m } = w;
  let hash = FNV_START;
  for (let i = 0; i < m.length; i++) {
    const value = m[i]!;
    hash = Math.imul(hash ^ (value & 0xff), FNV_PRIME);
    hash = Math.imul(hash ^ ((value >>> 8) & 0xff), FNV_PRIME);
    hash = Math.imul(hash ^ ((value >>> 16) & 0xff), FNV_PRIME);
    hash = Math.imul(hash ^ (value >>> 24), FNV_PRIME);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
