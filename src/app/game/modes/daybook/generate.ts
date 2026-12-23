import type { DexTextLang } from '../../../core/api/dex-texts';
import type { Trait } from '../../../core/api/trait-index';
import { drawBridge } from './bridge';
import { drawLineup } from './lineup';
import { pageAnswers } from './seed';
import type { DaybookState } from './types';

/**
 * The untouched page of a seed. `day` drives the weekday pool, the lineup's measure and the draw
 * history; no family appears twice on a page.
 */
export function buildPage(
  seed: string,
  day: string,
  traits: readonly Trait[],
  textLang: DexTextLang,
): DaybookState {
  const answers = pageAnswers(seed, day, traits);
  const chain = (id: number) => traits[id - 1]!.chain;
  const taken = new Set([chain(answers.dossier), chain(answers.cry)]);
  const lineup = drawLineup(seed, day, traits, taken);
  for (const id of lineup.ids) taken.add(chain(id));
  const bridge = drawBridge(seed, day, traits, taken);
  return {
    gen: 1,
    rev: 0,
    date: day,
    step: 0,
    screen: 'solve',
    dossier: { answer: answers.dossier, textLang, hints: 0, guesses: [], status: 'open' },
    cry: { answer: answers.cry, guesses: [], mode: 'audio', status: 'open' },
    lineup: { ...lineup, first: null, checks: 0, status: 'open' },
    bridge: { ...bridge, path: [bridge.start], undos: 0, status: 'open' },
  };
}
