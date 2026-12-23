import { beforeEach, describe, expect, it } from 'vitest';
import { EnvelopeStore } from '../../core/storage/envelope-store';
import { battleReport } from './events';
import { applyProgress, readJournal } from './store';

const DAY = '2026-12-23';
const win = battleReport({
  mode: 'arena',
  won: true,
  turns: 4,
  used: [{ id: 6, types: ['fire'] }],
  foes: [{ id: 9, types: ['water'] }],
});
const stored = (key: string) => localStorage.getItem(`pv:${key}`);

describe('progress store', () => {
  beforeEach(() => localStorage.clear());

  it('adds up the battles of two tabs', () => {
    const here = new EnvelopeStore();
    const there = new EnvelopeStore();
    applyProgress(here, win, DAY);
    applyProgress(there, win, DAY);
    applyProgress(here, win, DAY);
    expect(readJournal(here).modes).toEqual({ arena: { n: 3, w: 3 } });
    expect(JSON.parse(stored('progress:species')!)).toEqual({
      v: 1,
      data: { 6: [0, 3, 3], 9: [1, 0, 0] },
    });
  });

  it('starts anew over an unreadable diary and keeps a copy of it', () => {
    localStorage.setItem('pv:progress:journal', '{broken');
    const store = new EnvelopeStore();
    applyProgress(store, win, DAY);
    expect(readJournal(store)).toMatchObject({ since: DAY, modes: { arena: { n: 1, w: 1 } } });
    expect(stored('progress:journal:corrupt')).toBe('{broken');
  });

  it('never overwrites the diary of a newer version', () => {
    const newer = JSON.stringify({ v: 99, data: { anything: true } });
    localStorage.setItem('pv:progress:journal', newer);
    applyProgress(new EnvelopeStore(), win, DAY);
    expect(stored('progress:journal')).toBe(newer);
    expect(stored('progress:species')).not.toBeNull();
  });
});
