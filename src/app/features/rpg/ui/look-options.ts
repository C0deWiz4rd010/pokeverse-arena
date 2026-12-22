/** What the look editor offers: per tab, groups of options that each give a complete new look. */
import { PLAYER_LOOKS } from '../../../game/rpg/cast';
import { PRESET_LOOKS } from '../../../game/rpg/trainer/cast-looks';
import { EYES, HAIR_STYLES, HATS, MOUTHS, TOPS, type Hex, type TrainerLook } from '../../../game/rpg/trainer/look';
import {
  CLOTHES_COLORS,
  EYE_COLORS,
  HAIR_COLORS,
  SKIN_SWATCHES,
  sameLook,
  type Swatch,
} from '../../../game/rpg/trainer/look-codec';
import { LOOK_NAMES } from './identity';

export type LookTab = 'presets' | 'skin' | 'hair' | 'hat' | 'top' | 'trousers' | 'pack' | 'eyes' | 'extras';

export const LOOK_TABS: readonly { readonly id: LookTab; readonly label: string }[] = [
  { id: 'presets', label: 'Presets' },
  { id: 'skin', label: 'Skin' },
  { id: 'hair', label: 'Hair' },
  { id: 'hat', label: 'Hat' },
  { id: 'top', label: 'Top' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'pack', label: 'Backpack' },
  { id: 'eyes', label: 'Face' },
  { id: 'extras', label: 'Extras' },
];

export interface LookOption {
  readonly name: string;
  readonly checked: boolean;
  /** The look with this option applied. */
  readonly next: TrainerLook;
  /** What the button pictures, where that differs from `next`. */
  readonly art: TrainerLook;
  /** A preset's proper name, the same in every language. */
  readonly proper?: true;
  /** Set for a colour: the swatch beside the name. */
  readonly hex?: Hex;
}

export interface LookGroup {
  readonly label: string;
  /** How an option pictures itself. */
  readonly show: 'face' | 'front' | 'back' | 'swatch';
  readonly options: readonly LookOption[];
}

const HAIR_NAMES = ['Bald', 'Short hair', 'Spiky', 'Long hair', 'Bun', 'Twin tails', 'Bob cut', 'Curls', 'Ponytail', 'Mohawk'];
const HAT_NAMES = ['No hat', 'Cap', 'Sun hat', 'Beanie', 'Nurse cap', 'Headband', 'Helmet', 'Crown', 'Hood', 'Goggles'];
const TOP_NAMES = ['Jacket', 'Coat', 'Dress', 'T-shirt', 'Swimwear', 'Robe'];
const EYE_NAMES = ['Open eyes', 'Happy eyes', 'Stern eyes'];
const MOUTH_NAMES = ['Smile', 'Grin', 'Straight mouth'];

function option(look: TrainerLook, name: string, change: Partial<TrainerLook>, hex?: Hex): LookOption {
  const next = { ...look, ...change };
  return { name, next, art: next, checked: sameLook(look, next), ...(hex ? { hex } : {}) };
}

export function lookGroups(tab: LookTab, look: TrainerLook): readonly LookGroup[] {
  const styles = <K extends keyof TrainerLook>(
    label: string,
    show: LookGroup['show'],
    key: K,
    values: readonly TrainerLook[K][],
    names: readonly string[],
  ): LookGroup => ({
    label,
    show,
    options: values.map((v, i) => option(look, names[i]!, { [key]: v })),
  });
  const colors = (label: string, key: keyof TrainerLook, list: readonly Swatch[]): LookGroup => ({
    label,
    show: 'swatch',
    options: list.map((s) => option(look, s.name, { [key]: s.hex }, s.hex)),
  });
  switch (tab) {
    case 'presets':
      return [
        {
          label: 'Presets',
          show: 'face',
          options: PLAYER_LOOKS.map((key) => ({
            name: LOOK_NAMES[key],
            next: PRESET_LOOKS[key],
            art: PRESET_LOOKS[key],
            proper: true,
            checked: sameLook(look, PRESET_LOOKS[key]),
          })),
        },
      ];
    case 'skin':
      return [colors('Skin tone', 'skin', SKIN_SWATCHES)];
    case 'hair': {
      const cuts = styles('Hair style', 'face', 'hair', HAIR_STYLES, HAIR_NAMES);
      return [
        // without the hat, or half the cuts would look the same
        { ...cuts, options: cuts.options.map((o) => ({ ...o, art: { ...o.next, hat: 'none' } })) },
        colors('Hair colour', 'hairColor', HAIR_COLORS),
      ];
    }
    case 'hat':
      return [
        styles('Headgear', 'face', 'hat', HATS, HAT_NAMES),
        ...(look.hat === 'none' ? [] : [colors('Hat colour', 'hatColor', CLOTHES_COLORS)]),
      ];
    case 'top':
      return [
        styles('Cut', 'front', 'top', TOPS, TOP_NAMES),
        colors('Main colour', 'topColor', CLOTHES_COLORS),
        colors('Shirt colour', 'shirtColor', CLOTHES_COLORS),
        colors('Trim colour', 'accent', CLOTHES_COLORS),
      ];
    case 'trousers':
      return [
        {
          label: 'Length',
          show: 'front',
          options: [
            option(look, 'Long trousers', { shorts: false }),
            option(look, 'Shorts', { shorts: true }),
          ],
        },
        colors('Trouser colour', 'legColor', CLOTHES_COLORS),
        colors('Shoe colour', 'shoeColor', CLOTHES_COLORS),
      ];
    case 'pack':
      return [
        {
          label: 'Backpack',
          show: 'back',
          options: [
            option(look, 'No backpack', { pack: null }),
            ...CLOTHES_COLORS.map((s) => option(look, s.name, { pack: s.hex }, s.hex)),
          ],
        },
      ];
    case 'eyes':
      return [
        styles('Eyes', 'face', 'eyes', EYES, EYE_NAMES),
        colors('Eye colour', 'eyeColor', EYE_COLORS),
        styles('Mouth', 'face', 'mouth', MOUTHS, MOUTH_NAMES),
      ];
    case 'extras':
      return [
        styles('Glasses', 'face', 'glasses', [false, true], ['No glasses', 'With glasses']),
        styles('Beard', 'face', 'beard', [false, true], ['No beard', 'With beard']),
      ];
  }
}
