/** The colours of the 18 types, as the drawing library wants them. */
import { POKEMON_TYPES } from '../../../core/utils/type-chart';
import { mixColor } from '../../rpg/overworld/grade';

const WHITE = 0xffffff;
/** So much white is mixed in: light dots can be seen on grass, stone and ash alike. */
const LIGHTER = 0.3;

/** By the column `type` of areas; 0, which belongs to nobody, is white. */
export function typeTints(): readonly number[] {
  const style = getComputedStyle(document.documentElement);
  const tints = POKEMON_TYPES.map((type) => {
    const [, hex] = /^#([\da-f]{6})$/i.exec(style.getPropertyValue(`--type-${type}`).trim()) ?? [];
    return hex ? mixColor(parseInt(hex, 16), WHITE, LIGHTER) : WHITE;
  });
  return [WHITE, ...tints];
}
