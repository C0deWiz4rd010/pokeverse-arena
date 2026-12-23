import { describe, expect, it } from 'vitest';
import { buildPage } from './generate';
import { TRAITS } from './page.testing';
import { daybookSeed } from './seed';
import { parseDaybookState } from './state';

const day = '2026-12-23';
const page = buildPage(daybookSeed(day), day, TRAITS, 'en');

describe('parseDaybookState', () => {
  it('refuses a damaged run', () => {
    const { dossier, cry, lineup, bridge } = page;
    const damaged: unknown[] = [
      null,
      { ...page, gen: 2 },
      { ...page, rev: -1 },
      { ...page, step: 4 },
      // A later puzzle cannot be closed, the current one cannot be open once solved.
      { ...page, step: 1 },
      { ...page, screen: 'solved' },
      { ...page, dossier: { ...dossier, textLang: 'fr' } },
      { ...page, dossier: { ...dossier, guesses: [1, 1] } },
      { ...page, dossier: { ...dossier, guesses: [dossier.answer] } },
      { ...page, cry: { ...cry, answer: 0 } },
      { ...page, lineup: { ...lineup, order: lineup.order.slice(1) } },
      { ...page, lineup: { ...lineup, checks: 1 } },
      { ...page, bridge: { ...bridge, path: [bridge.goal] } },
      { ...page, bridge: { ...bridge, path: [bridge.start, bridge.goal] } },
    ];
    for (const raw of damaged) expect(parseDaybookState(raw), JSON.stringify(raw)).toBeNull();
    expect(parseDaybookState(page)).toEqual(page);
  });
});
