/** The equipment as the travel board and the result show it: a sign and what it is good for. */
import type { KitItem } from '../../game/modes/safari/risk';
import type { Glyph } from './glyph';

export const KIT_LOOK: Readonly<Record<KitItem, { readonly glyph: Glyph; readonly text: string }>> =
  {
    ball: { glyph: 'ball', text: 'You start with one more ball.' },
    look: {
      glyph: 'glass',
      text: 'They show who waits at the next step, on every way.',
    },
    bait: { glyph: 'bait', text: 'You start with one more bait.' },
    shortcut: { glyph: 'tent', text: 'Your first way to camp costs only 1 step.' },
    ball2: { glyph: 'ball', text: 'You start with two more balls in all.' },
    look2: { glyph: 'glass', text: 'You can use the binoculars twice per expedition.' },
  };
