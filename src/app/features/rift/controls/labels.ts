/** What the controls are called and which key or button they are, for every way to play. */
import { TYPE_ICONS } from '../../../core/ui/icon/type-icons';
import type { IconName } from '../../../core/ui/icon/icons.data';
import type { PokemonType } from '../../../core/utils/type-chart';
import type { Kit } from '../../../game/rift/types';
import type { InputMode } from './rift-input';

/** One of the five round buttons, numbered as in the input. */
export interface ButtonInfo {
  readonly id: number;
  readonly icon: IconName;
  /** Null for the dodge. */
  readonly type: PokemonType | null;
  /** Slug of the move; null for the dodge. */
  readonly move: string | null;
}

export function buttonsOf(kit: Pick<Kit, 'moves'>): readonly ButtonInfo[] {
  return [
    { id: 0, icon: 'wind', type: null, move: null },
    ...kit.moves.map(({ type, slug }, slot) => ({
      id: slot + 1,
      icon: TYPE_ICONS[type],
      type,
      move: slug,
    })),
  ];
}

const KEYS = ['', 'J', 'K', 'L', 'I'] as const;
const PAD = ['B', 'A', 'X', 'Y', 'RB'] as const;

/**
 * The key for a button; null for fingers, which press the button itself. `space` is what the space
 * bar is called. Letters must stay out of the dictionary: there "L" is a lost battle.
 */
export function keyOf(mode: InputMode, button: number, space: string): string | null {
  if (mode === 'touch') return null;
  return mode === 'pad' ? PAD[button]! : KEYS[button]! || space;
}
