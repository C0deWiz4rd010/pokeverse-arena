import { describe, expect, it } from 'vitest';
import genusDe from '../../../../../public/data/genus-de.json';
import genusEn from '../../../../../public/data/genus-en.json';
import namesDe from '../../../../../public/data/species-names-de.json';
import { isFamilyMiss } from './compare';
import { buildPage } from './generate';
import { TRAITS, solution } from './page.testing';
import { createRedactor } from './redact';
import { NO_GENUS_HINT, dossierLadder, reduce } from './reduce';
import { pageScores } from './score';
import { daybookSeed } from './seed';
import { parseDaybookState } from './state';
import type { DaybookAction, DaybookState } from './types';

const day = '2026-12-23';
const fresh = buildPage(daybookSeed(day), day, TRAITS, 'en');
const act = (state: DaybookState, ...actions: DaybookAction[]) =>
  actions.reduce((s, a) => reduce(s, a, { traits: TRAITS }), state);
const solve = (state: DaybookState) => act(state, ...solution(state));

/** Species outside the family of `id`, in Dex order. */
const strangers = (id: number, n: number) =>
  TRAITS.filter((m) => m.chain !== TRAITS[id - 1]!.chain)
    .slice(0, n)
    .map((m): DaybookAction => ({ t: 'guess', id: m.id }));

describe('reduce', () => {
  it('plays a whole page to full marks, staying valid after every action', () => {
    let state = fresh;
    for (let step = 0; step < 4; step++) {
      for (const action of solution(state)) {
        const next = act(state, action);
        expect(next.rev).toBe(state.rev + 1);
        expect(parseDaybookState(JSON.parse(JSON.stringify(next)))).toEqual(next);
        state = next;
      }
      expect(state.screen).toBe('solved');
      state = act(state, { t: 'next' });
    }
    expect(state.screen).toBe('result');
    expect(pageScores(state, TRAITS)).toEqual([100, 100, 100, 100]);
  });

  it('returns the same object for an illegal action', () => {
    const illegal: DaybookAction[] = [
      { t: 'next' },
      { t: 'check' },
      { t: 'undo' },
      { t: 'card' },
      { t: 'guess', id: 5000 },
    ];
    for (const action of illegal) expect(act(fresh, action)).toBe(fresh);
    const guessed = act(fresh, ...strangers(fresh.dossier.answer, 1));
    expect(act(guessed, ...strangers(fresh.dossier.answer, 1))).toBe(guessed);
    const done = solve(fresh);
    expect(act(done, { t: 'hint' })).toBe(done);
  });

  it('closes the file after eight misses and stops hints at the end of the ladder', () => {
    const state = act(fresh, ...strangers(fresh.dossier.answer, 8));
    expect(state.dossier.status).toBe('failed');
    expect(state.screen).toBe('solved');
    let hinted = fresh;
    for (let i = 0; i < 9; i++) hinted = act(hinted, { t: 'hint' });
    expect(hinted.dossier.hints).toBe(dossierLadder(hinted.dossier.answer).length);
  });

  it('gives the cry three counted tries and one free family miss', () => {
    const cry = act(solve(fresh), { t: 'next' });
    const family = TRAITS.filter((m) => isFamilyMiss(m.id, cry.cry.answer, TRAITS));
    let state = act(cry, ...strangers(cry.cry.answer, 2));
    if (family[0]) {
      state = act(state, { t: 'guess', id: family[0].id });
      expect(state.cry.status).toBe('open');
    }
    state = act(state, strangers(cry.cry.answer, 3)[2]!);
    expect(state.cry.status).toBe('failed');
  });

  it('allows a second lineup check only for a changed order, and then closes', () => {
    let state = fresh;
    for (let i = 0; i < 2; i++) state = act(solve(state), { t: 'next' });
    const checked = act(state, { t: 'check' });
    expect(checked.lineup).toMatchObject({ checks: 1, first: state.lineup.order });
    expect(act(checked, { t: 'check' })).toBe(checked);
    expect(act(checked, { t: 'giveUp' }).lineup.status).toBe('failed');
  });

  it('counts an undone bridge step', () => {
    let state = fresh;
    for (let i = 0; i < 3; i++) state = act(solve(state), { t: 'next' });
    const [first] = solution(state);
    const back = act(state, first!, { t: 'undo' });
    expect(back.bridge).toMatchObject({ path: [state.bridge.start], undos: 1 });
  });
});

describe('NO_GENUS_HINT', () => {
  it('lists exactly the species whose genus names their family', () => {
    for (const [lang, file] of [
      ['en', genusEn],
      ['de', genusDe],
    ] as const) {
      const redactor = createRedactor({
        traits: TRAITS,
        germanNames: namesDe.de,
        flavor: [],
        lang,
      });
      const named = TRAITS.filter((m) => redactor.genusNamesFamily(file.text[m.id - 1]!, m.id));
      expect(
        named.map((m) => m.id),
        lang,
      ).toEqual([...NO_GENUS_HINT]);
    }
  });
});
