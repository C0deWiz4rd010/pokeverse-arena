/**
 * What a trainer looks like, as plain data. Every person of the Adventure, the player included, is
 * drawn from such a look: `figure.ts` composes the walking figure, `portrait.ts` the matching face.
 */
export const SKINS = ['#fbd9bd', '#f8c79c', '#e8b088', '#d89a68', '#9a6240', '#7a4a32'] as const;
export const HAIR_STYLES = ['none', 'short', 'spiky', 'long', 'bun', 'twin', 'bob', 'curly', 'ponytail', 'mohawk'] as const;
export const HATS = ['none', 'cap', 'sunhat', 'beanie', 'nurse', 'headband', 'helmet', 'crown', 'hood', 'goggles'] as const;
export const TOPS = ['jacket', 'coat', 'dress', 'tee', 'swim', 'robe'] as const;
export const EYES = ['open', 'happy', 'stern'] as const;
export const MOUTHS = ['smile', 'grin', 'flat'] as const;

export type HairStyle = (typeof HAIR_STYLES)[number];
export type Hat = (typeof HATS)[number];
export type Top = (typeof TOPS)[number];
export type Eyes = (typeof EYES)[number];
export type Mouth = (typeof MOUTHS)[number];
/** `#rrggbb` */
export type Hex = `#${string}`;

export interface TrainerLook {
  readonly skin: Hex;
  readonly hair: HairStyle;
  readonly hairColor: Hex;
  readonly hat: Hat;
  readonly hatColor: Hex;
  readonly top: Top;
  readonly topColor: Hex;
  readonly shirtColor: Hex;
  readonly legColor: Hex;
  readonly shoeColor: Hex;
  /** Ribbons, belts, badges on hats. */
  readonly accent: Hex;
  /** Backpack colour, or null without one. */
  readonly pack: Hex | null;
  readonly eyeColor: Hex;
  readonly eyes: Eyes;
  readonly mouth: Mouth;
  readonly beard: boolean;
  readonly glasses: boolean;
  /** Short trousers (bare legs below the knee). */
  readonly shorts?: boolean;
}
