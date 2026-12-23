import { describe, expect, it } from 'vitest';
import { APP_VERSION } from '../../core/version';
import { compareVersions, isVersion } from '../../game/news/whats-new';
import { NOTES } from './notes';

describe('release notes', () => {
  it('lists each version once, newest first, none newer than the app', () => {
    for (const [i, n] of NOTES.entries()) {
      expect(isVersion(n.version), n.version).toBe(true);
      expect(n.date, n.version).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(compareVersions(n.version, APP_VERSION), n.version).toBeLessThanOrEqual(0);
      const older = NOTES[i + 1];
      if (older) expect(compareVersions(n.version, older.version), n.version).toBe(1);
    }
  });

  it('says the same in both languages, in short sentences', () => {
    for (const n of NOTES) {
      expect(n.en.length, n.version).toBeGreaterThanOrEqual(1);
      expect(n.en.length, n.version).toBeLessThanOrEqual(4);
      expect(n.de.length, n.version).toBe(n.en.length);
      for (const sentence of [...n.en, ...n.de])
        expect(sentence.length, sentence).toBeLessThanOrEqual(90);
    }
  });
});
