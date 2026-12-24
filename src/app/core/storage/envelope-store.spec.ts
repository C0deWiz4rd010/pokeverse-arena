import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EnvelopeStore } from './envelope-store';
import { asBoolean, asIdList, asStringList } from './guards';

describe('EnvelopeStore', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('round-trips under the pv: namespace', () => {
    const s = new EnvelopeStore();
    expect(s.write('thing', { a: 1 })).toBe(true);
    expect(localStorage.getItem('pv:thing')).toBe('{"v":1,"data":{"a":1}}');
    expect(s.read('thing', null)).toEqual({ a: 1 });
  });

  it('imports a legacy key once and removes it', () => {
    localStorage.setItem('arena:badges', '["fire","water"]');
    const s = new EnvelopeStore();
    expect(s.read<string[]>('arena:badges', [])).toEqual(['fire', 'water']);
    expect(localStorage.getItem('arena:badges')).toBeNull();
    expect(s.read<string[]>('arena:badges', [])).toEqual(['fire', 'water']); // now from pv:
  });

  it('converts legacy scalars (champion flag, coins)', () => {
    localStorage.setItem('arena:champion', '1');
    localStorage.setItem('arena:coins', '120');
    const s = new EnvelopeStore();
    expect(s.read('arena:champion', false)).toBe(true);
    expect(s.read('arena:coins', 0)).toBe(120);
  });

  it('keeps the legacy key and falls back when it is unusable', () => {
    localStorage.setItem('spire:meta', '{broken');
    localStorage.setItem('arena:coins', 'abc');
    const s = new EnvelopeStore();
    expect(s.read('spire:meta', 'fb')).toBe('fb');
    expect(s.read('arena:coins', 7)).toBe(7);
    expect(localStorage.getItem('spire:meta')).toBe('{broken');
  });

  it('prefers the new key over a stale legacy one', () => {
    const s = new EnvelopeStore();
    s.write('arena:coins', 50);
    localStorage.setItem('arena:coins', '999');
    expect(s.read('arena:coins', 0)).toBe(50);
  });

  it('backs up a corrupt blob and reports failed writes', () => {
    let failed = 0;
    const s = new EnvelopeStore(() => failed++);
    localStorage.setItem('pv:x', 'nope');
    expect(s.read('x', 1)).toBe(1);
    expect(localStorage.getItem('pv:x:corrupt')).toBe('nope');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    expect(s.write('y', 1)).toBe(false);
    expect(failed).toBe(1);
  });

  it('lets the write-failed handler be swapped later', () => {
    const s = new EnvelopeStore();
    const handler = vi.fn();
    s.setWriteFailedHandler(handler);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    s.write('y', 1);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  describe('guards', () => {
    it('returns the guarded value', () => {
      const s = new EnvelopeStore();
      s.write('ids', [1, 'x', 3]);
      expect(s.read('ids', [], asIdList)).toEqual([1, 3]);
    });

    it('falls back and keeps a corrupt copy when the shape is wrong', () => {
      const s = new EnvelopeStore();
      localStorage.setItem('pv:flag', '{"v":1,"data":"yes"}');
      expect(s.read('flag', false, asBoolean)).toBe(false);
      expect(localStorage.getItem('pv:flag:corrupt')).toBe('{"v":1,"data":"yes"}');
    });

    it('guards legacy imports too', () => {
      localStorage.setItem('arena:badges', '{"not":"a list"}');
      const s = new EnvelopeStore();
      expect(s.read('arena:badges', [] as string[], asStringList)).toEqual([]);
    });

    it('treats a non-envelope blob as corrupt', () => {
      const s = new EnvelopeStore();
      localStorage.setItem('pv:x', '[1,2]');
      expect(s.read('x', 'fb')).toBe('fb');
      expect(localStorage.getItem('pv:x:corrupt')).toBe('[1,2]');
    });
  });

  describe('versions', () => {
    const table = { thing: [(d: unknown) => ({ ...(d as object), upgraded: true })] };

    it('migrates older data and writes it back upgraded', () => {
      const s = new EnvelopeStore(undefined, table);
      localStorage.setItem('pv:thing', '{"v":1,"data":{"a":1}}');
      expect(s.read('thing', null)).toEqual({ a: 1, upgraded: true });
      expect(JSON.parse(localStorage.getItem('pv:thing')!)).toEqual({
        v: 2,
        data: { a: 1, upgraded: true },
      });
    });

    it('writes back the migrated data, not a projecting guard result', () => {
      const s = new EnvelopeStore(undefined, table);
      localStorage.setItem('pv:thing', '{"v":1,"data":{"a":1,"b":2}}');
      const peek = (v: unknown) => ({ keys: Object.keys(v as object).length });
      expect(s.read('thing', { keys: 0 }, peek)).toEqual({ keys: 3 });
      expect(JSON.parse(localStorage.getItem('pv:thing')!).data).toEqual({
        a: 1,
        b: 2,
        upgraded: true,
      });
    });

    it('never downgrades data from a newer app version', () => {
      const s = new EnvelopeStore();
      const future = '{"v":9,"data":{"fancy":true}}';
      localStorage.setItem('pv:thing', future);
      expect(s.read('thing', 'fb')).toBe('fb');
      expect(s.isFrozen('thing')).toBe(true);
      expect(localStorage.getItem('pv:thing:future')).toBe(future);
      expect(s.write('thing', { plain: true })).toBe(false);
      s.remove('thing');
      expect(localStorage.getItem('pv:thing')).toBe(future);
    });

    it('falls back when a migration throws', () => {
      const s = new EnvelopeStore(undefined, {
        thing: [
          () => {
            throw new Error('bad');
          },
        ],
      });
      localStorage.setItem('pv:thing', '{"v":1,"data":1}');
      expect(s.read('thing', 'fb')).toBe('fb');
      expect(localStorage.getItem('pv:thing:corrupt')).not.toBeNull();
    });
  });

  describe('cross-tab changes', () => {
    it('notifies subscribers of their own key only', () => {
      const s = new EnvelopeStore();
      const a = vi.fn();
      const b = vi.fn();
      s.subscribe('a', a);
      s.subscribe('b', b);
      s.handleStorageEvent({ key: 'pv:a' });
      s.handleStorageEvent({ key: 'unrelated' });
      expect(a).toHaveBeenCalledTimes(1);
      expect(b).not.toHaveBeenCalled();
    });

    it('notifies everyone when another tab clears storage', () => {
      const s = new EnvelopeStore();
      const a = vi.fn();
      const b = vi.fn();
      s.subscribe('a', a);
      s.subscribe('b', b);
      s.handleStorageEvent({ key: null });
      expect(a).toHaveBeenCalledTimes(1);
      expect(b).toHaveBeenCalledTimes(1);
    });

    it('listens on window and stops after the last unsubscribe', () => {
      const add = vi.spyOn(window, 'addEventListener');
      const remove = vi.spyOn(window, 'removeEventListener');
      const s = new EnvelopeStore();
      const fn = vi.fn();
      const off = s.subscribe('a', fn);
      expect(add).toHaveBeenCalledWith('storage', expect.any(Function));
      window.dispatchEvent(new StorageEvent('storage', { key: 'pv:a' }));
      expect(fn).toHaveBeenCalledTimes(1);
      off();
      expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    });
  });

  describe('what did not fit', () => {
    const full = () =>
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });

    it('remembers the last value until a write works or the key is removed', () => {
      const s = new EnvelopeStore();
      s.write('x', 1);
      const quota = full();
      s.write('x', 2);
      s.write('x', 3);
      s.write('y', 4);
      s.write('z', 5);
      expect(s.unwritten()).toEqual({
        'pv:x': '{"v":1,"data":3}',
        'pv:y': '{"v":1,"data":4}',
        'pv:z': '{"v":1,"data":5}',
      });
      quota.mockRestore();
      s.write('x', 6);
      s.remove('y');
      expect(s.unwritten()).toEqual({ 'pv:z': '{"v":1,"data":5}' });
      s.forgetUnwritten();
      expect(s.unwritten()).toEqual({});
    });

    it('leaves out what another tab replaced since', () => {
      const s = new EnvelopeStore();
      s.write('x', 1);
      const quota = full();
      s.write('x', 2);
      quota.mockRestore();
      localStorage.setItem('pv:x', '{"v":1,"data":9}');
      expect(s.unwritten()).toEqual({});
    });
  });

  describe('seal', () => {
    it('ignores writes and removes without reporting a failure, until unsealed', () => {
      const failed = vi.fn();
      const s = new EnvelopeStore(failed);
      s.write('x', 1);
      s.seal();
      expect(s.write('x', 2)).toBe(false);
      expect(s.write('y', 2)).toBe(false);
      s.remove('x');
      expect(s.read('x', 0)).toBe(1);
      expect(localStorage.getItem('pv:y')).toBeNull();
      expect(failed).not.toHaveBeenCalled();

      s.unseal();
      expect(s.write('x', 3)).toBe(true);
      expect(s.read('x', 0)).toBe(3);
    });
  });
});
