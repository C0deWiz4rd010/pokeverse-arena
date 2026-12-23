import { describe, expect, it } from 'vitest';
import { buildPage } from './generate';
import { TRAITS } from './page.testing';
import { daybookSeed, freeSeed, pageAnswers } from './seed';
import { parseDaybookState } from './state';

const day = '2026-12-26';

describe('buildPage', () => {
  it('builds an untouched, valid page that is the same every time', () => {
    const page = buildPage(daybookSeed(day), day, TRAITS, 'de');
    expect(page).toEqual(buildPage(daybookSeed(day), day, TRAITS, 'de'));
    expect(page).toMatchObject({ rev: 0, step: 0, screen: 'solve', date: day });
    expect(page.dossier.textLang).toBe('de');
    expect(page.bridge.path).toEqual([page.bridge.start]);
    expect(page.dossier.answer).toBe(pageAnswers(daybookSeed(day), day, TRAITS).dossier);
    expect(parseDaybookState(JSON.parse(JSON.stringify(page)))).toEqual(page);
  });

  it('uses no family twice on a page, also in practice', () => {
    for (const seed of [daybookSeed(day), freeSeed(7), freeSeed(8), freeSeed(9)]) {
      const { dossier, cry, lineup, bridge } = buildPage(seed, day, TRAITS, 'en');
      const ids = [dossier.answer, cry.answer, ...lineup.ids, bridge.start, bridge.goal];
      expect(new Set(ids.map((id) => TRAITS[id - 1]!.chain)).size, seed).toBe(ids.length);
    }
  });

  it('does not depend on the language of the text', () => {
    const en = buildPage(daybookSeed(day), day, TRAITS, 'en');
    const de = buildPage(daybookSeed(day), day, TRAITS, 'de');
    expect({ ...de, dossier: { ...de.dossier, textLang: 'en' } }).toEqual(en);
  });
});
