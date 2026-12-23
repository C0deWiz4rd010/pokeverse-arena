import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  applyRestore,
  buildBackup,
  isOwnedKey,
  parseBackup,
  resetProgress,
} from './backup';

/** In-memory Storage with an optional key that refuses writes (quota). */
function memStorage(data: Record<string, string>, failOn?: string) {
  const map = new Map(Object.entries(data));
  return {
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (k === failOn) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k: string) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

const file = (entries: Record<string, unknown>, format = BACKUP_FORMAT) =>
  JSON.stringify({ app: 'pokeverse-arena', format, entries });

describe('backup', () => {
  it("only owns this app's keys", () => {
    expect(isOwnedKey('pv:rpg:save')).toBe(true);
    expect(isOwnedKey('arena:badges')).toBe(true);
    expect(isOwnedKey('sfx:volume')).toBe(true);
    expect(isOwnedKey('music:volume')).toBe(true);
    expect(isOwnedKey('other-site:token')).toBe(false);
    expect(isOwnedKey('pv:rpg:save:corrupt')).toBe(false);
    expect(isOwnedKey('pv:rpg:save:future')).toBe(false);
  });

  it('exports owned keys — roster, sound and language included — and round-trips', () => {
    const b = buildBackup(
      memStorage({
        'pv:rpg:save': '{"v":1,"data":{}}',
        'pv:team-builder:roster': '{"v":1,"data":[{"id":25}]}',
        'cry:muted': '1',
        'sfx:volume': '0.4',
        'pv:locale': 'de',
        foreign: '{}',
      }),
      '3.1.0',
    );
    expect(b.format).toBe(2);
    expect(Object.keys(b.entries).sort()).toEqual([
      'cry:muted',
      'pv:locale',
      'pv:rpg:save',
      'pv:team-builder:roster',
      'sfx:volume',
    ]);
    const parsed = parseBackup(JSON.stringify(b));
    expect(parsed).toEqual({ ok: true, entries: b.entries, newer: 0 });
  });

  it('still imports a format-1 file', () => {
    expect(parseBackup(file({ 'pv:a': '{"x":1}' }, 1)).ok).toBe(true);
  });

  it('rejects foreign, malformed, oversized and future files', () => {
    expect(parseBackup('nope').ok).toBe(false);
    expect(parseBackup('{"app":"x"}').ok).toBe(false);
    expect(parseBackup(file({ 'pv:a': '1' }, 99)).ok).toBe(false);
    expect(parseBackup(' '.repeat(10_000_001)).ok).toBe(false);
  });

  it('drops non-owned keys, non-JSON values and oversized raw strings', () => {
    const r = parseBackup(
      file({
        'pv:a': '{"x":1}',
        evil: '{}',
        'pv:b': 'not json',
        'pv:c': 5,
        'pv:locale': 'de',
        'sfx:muted': 'x'.repeat(100),
      }),
    );
    expect(r).toEqual({ ok: true, entries: { 'pv:a': '{"x":1}', 'pv:locale': 'de' }, newer: 0 });
  });

  it('skips saves written by a newer app version', () => {
    const r = parseBackup(file({ 'pv:a': '{"v":1,"data":1}', 'pv:b': '{"v":7,"data":1}' }));
    expect(r).toEqual({ ok: true, entries: { 'pv:a': '{"v":1,"data":1}' }, newer: 1 });
  });

  describe('applyRestore', () => {
    it('replaces progress, keeps preferences the file lacks, ignores foreign keys', () => {
      const s = memStorage({
        'pv:old-progress': '1',
        'pv:theme:accent': '{"v":1,"data":"ember"}',
        'pv:locale': 'de',
        foreign: 'keep',
      });
      expect(applyRestore(s, { 'pv:arena:coins': '{"v":1,"data":5}' })).toEqual({ ok: true });
      expect(s.dump()).toEqual({
        'pv:theme:accent': '{"v":1,"data":"ember"}',
        'pv:locale': 'de',
        foreign: 'keep',
        'pv:arena:coins': '{"v":1,"data":5}',
      });
    });

    it('rolls back to the previous save when a write fails', () => {
      const before = { 'pv:a': '1', 'pv:b': '2' };
      const s = memStorage(before, 'pv:big');
      const r = applyRestore(s, { 'pv:a': '9', 'pv:big': '3' });
      expect(r).toEqual({ ok: false, rolledBack: true });
      expect(s.dump()).toEqual(before);
    });
  });

  it('resetProgress clears progress but keeps preferences and foreign keys', () => {
    const s = memStorage({
      'pv:spire:meta': '{}',
      'arena:badges': '[]',
      'pv:locale': 'de',
      'sfx:volume': '0.5',
      'pv:settings:single-key-shortcuts': '{"v":1,"data":false}',
      foreign: 'x',
    });
    resetProgress(s);
    expect(s.dump()).toEqual({
      'pv:locale': 'de',
      'sfx:volume': '0.5',
      'pv:settings:single-key-shortcuts': '{"v":1,"data":false}',
      foreign: 'x',
    });
  });
});
