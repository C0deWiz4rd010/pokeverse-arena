import { describe, expect, it } from 'vitest';
import { compareVersions, unseenNotes, type ReleaseNote } from './whats-new';

const note = (version: string): ReleaseNote => ({
  version,
  date: '2026-12-23',
  en: [version],
  de: [version],
});

const NOTES = ['3.6.10', '3.6.9', '3.6.2', '3.5.0', '3.4.0'].map(note);
const versions = (seen: string | null, current: string) =>
  unseenNotes(NOTES, seen, current).map((n) => n.version);

describe('compareVersions', () => {
  it('compares the parts as numbers', () => {
    expect(compareVersions('3.6.10', '3.6.9')).toBe(1);
    expect(compareVersions('3.6.9', '3.6.10')).toBe(-1);
    expect(compareVersions('3.10.0', '3.9.9')).toBe(1);
    expect(compareVersions('3.6.0', '3.6.0')).toBe(0);
  });
});

describe('unseenNotes', () => {
  it('returns the notes after the seen version, newest first', () => {
    expect(versions('3.6.2', '3.6.10')).toEqual(['3.6.10', '3.6.9']);
  });

  it('returns at most three', () => {
    expect(versions('3.0.0', '3.6.10')).toEqual(['3.6.10', '3.6.9', '3.6.2']);
  });

  it('leaves out notes of versions this app does not have yet', () => {
    expect(versions('3.5.0', '3.6.9')).toEqual(['3.6.9', '3.6.2']);
  });

  it('has nothing without a usable seen version', () => {
    expect(versions(null, '3.6.10')).toEqual([]);
    expect(versions('', '3.6.10')).toEqual([]);
    expect(versions('yesterday', '3.6.10')).toEqual([]);
  });

  it('has nothing after a downgrade', () => {
    expect(versions('3.7.0', '3.6.10')).toEqual([]);
  });
});
