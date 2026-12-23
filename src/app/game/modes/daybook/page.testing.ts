/** The shipped data and a way to play a page to its end, for specs. */
import traitFile from '../../../../../public/data/traits.json';
import { parseTraits } from '../../../core/api/trait-index';
import { shortestPath } from './bridge';
import { lineupSorted } from './lineup';
import type { DaybookAction, DaybookState } from './types';

export const TRAITS = parseTraits(traitFile);

/** The actions that solve the puzzle on screen, at full marks. */
export function solution(state: DaybookState): DaybookAction[] {
  switch (state.step) {
    case 0:
      return [{ t: 'guess', id: state.dossier.answer }];
    case 1:
      return [{ t: 'guess', id: state.cry.answer }];
    case 2: {
      const { ids, key } = state.lineup;
      const order = [...state.lineup.order];
      const moves: DaybookAction[] = [];
      lineupSorted(ids, key, TRAITS).forEach((id, to) => {
        const from = order.indexOf(id);
        if (from === to) return;
        moves.push({ t: 'move', id, to });
        [order[from], order[to]] = [order[to]!, id];
      });
      return [...moves, { t: 'check' }];
    }
    default: {
      // The goal is appended by itself once it is one step away.
      const path = shortestPath(TRAITS, state.bridge.start, state.bridge.goal);
      return path.slice(1, -1).map((id) => ({ t: 'stepTo', id }));
    }
  }
}
