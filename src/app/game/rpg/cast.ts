/**
 * Everybody who appears in the Adventure: sprite key → character of the Ninja Adventure pack
 * (CC0, see public/rpg/LICENSE.md). `tools/build-rpg-atlas.mjs` packs them in this order, so the
 * position in the list is the position in `sheets/chars.png` and `sheets/faces.png`: append only.
 */
export const CAST = [
  // looks the player can choose
  ['boy', 'Boy'],
  ['girl', 'Woman'],
  ['redhead', 'SorcererBlack'],
  ['blonde', 'Villager4'],
  ['curly', 'Villager3'],
  ['princess', 'Princess'],
  // townsfolk
  ['prof', 'Master'],
  ['nurse', 'SorcererOrange'],
  ['clerk', 'Villager'],
  ['oldman', 'OldMan3'],
  ['granny', 'OldWoman'],
  ['gentleman', 'OldMan'],
  ['cook', 'OldMan2'],
  ['gardener', 'Villager5'],
  ['miner', 'Villager2'],
  // trainers
  ['rival', 'SamuraiBlue'],
  ['youngster', 'EggBoy'],
  ['lass', 'EggGirl'],
  ['hiker', 'Hunter'],
  ['scout', 'Inspector'],
  ['ranger', 'CamouflageGreen'],
  ['fighter', 'FighterRed'],
  ['boxer', 'FighterWhite'],
  ['diver', 'NinjaWater'],
  ['skier', 'Eskimo'],
  ['monk', 'Monk'],
  ['noble', 'Noble'],
  ['mage', 'NinjaMageBlack'],
  ['spark', 'NinjaThunder'],
  ['ember', 'NinjaFire'],
  ['shadow', 'NinjaDark'],
  ['frog', 'MaskFrog'],
  // leaders, league, legends
  ['leader', 'Samurai'],
  ['shaman', 'Shaman'],
  ['tengu', 'Tengu2'],
  ['sultan', 'Sultan2'],
  ['vampire', 'Vampire'],
  ['knight', 'Knight'],
  ['champion', 'KnightGold'],
  ['spirit', 'Spirit'],
] as const;

export type CastKey = (typeof CAST)[number][0];

/** Two-frame animals of `sheets/animals.png`, one row each (append only). */
export const ANIMALS = [
  // [key, pack sheet, width of one of the two frames]
  ['cat', 'CatOrange/SpriteSheet', 22],
  ['dog', 'Dog2/SpriteSheet', 16],
  ['chicken', 'Chicken/SpriteSheetWhite', 16],
  ['cow', 'Cow/SpriteSheetWhite', 16],
  ['horse', 'Horse/SpriteSheetBrown', 16],
  ['frog', 'Frog/SpriteSheet', 16],
  ['parrot', 'Parrot/SpriteSheetRed', 16],
  ['racoon', 'Racoon/SpriteSheet', 16],
  ['fish', 'Fish/SpriteSheetRed', 16],
] as const;

export type AnimalKey = (typeof ANIMALS)[number][0];

/** Speech-bubble emotes of `sheets/emotes.png`, in one row (append only). */
export const EMOTES = [
  ['alert', 'emote22'],
  ['question', 'emote23'],
  ['heart', 'emote27'],
  ['heartbreak', 'emote26'],
  ['happy', 'emote11'],
  ['sad', 'emote16'],
  ['angry', 'emote4'],
  ['dots', 'emote20'],
  ['sleep', 'emote28'],
  ['star', 'emote29'],
] as const;

export type EmoteKey = (typeof EMOTES)[number][0];

/* ------------------------------------------------------------- sheet lookup */

/** Members per row in the character and portrait atlases (CHARS_PER_ROW in the build tool). */
const PER_ROW = 8;
export const CHAR_CELL = 64;
export const FACE_CELL = 38;
export const CHARS_URL = 'rpg/sheets/chars.png';
export const FACES_URL = 'rpg/sheets/faces.png';
export const ANIMALS_URL = 'rpg/sheets/animals.png';
export const EMOTES_URL = 'rpg/sheets/emotes.png';

/** Looks the player can choose from. */
export const PLAYER_LOOKS = ['boy', 'girl', 'redhead', 'blonde', 'curly', 'princess'] as const satisfies readonly CastKey[];

const INDEX: ReadonlyMap<string, number> = new Map(CAST.map(([key], i) => [key, i]));

export function isCast(key: string | null | undefined): key is CastKey {
  return !!key && INDEX.has(key);
}

/** Column and row of a member in both atlases; unknown keys get the first one. */
export function castCell(key: string): { readonly col: number; readonly row: number } {
  const i = INDEX.get(key) ?? 0;
  return { col: i % PER_ROW, row: Math.floor(i / PER_ROW) };
}
