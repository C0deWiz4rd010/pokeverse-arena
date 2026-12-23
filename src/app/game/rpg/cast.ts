/** Everybody who appears in the Adventure, by sprite key; `trainer/cast-looks.ts` says what they wear. */
export const CAST = [
  // looks the player can choose
  'boy',
  'girl',
  'redhead',
  'blonde',
  'curly',
  'princess',
  // townsfolk
  'prof',
  'nurse',
  'clerk',
  'oldman',
  'granny',
  'gentleman',
  'cook',
  'gardener',
  'miner',
  // trainers
  'rival',
  'youngster',
  'lass',
  'hiker',
  'scout',
  'ranger',
  'fighter',
  'boxer',
  'diver',
  'skier',
  'monk',
  'noble',
  'mage',
  'spark',
  'ember',
  'shadow',
  'frog',
  'camper',
  'angler',
  'sailor',
  'dancer',
  'astronomer',
  'collector',
  'psychic',
  // leaders, league, legends
  'leader',
  'shaman',
  'tengu',
  'sultan',
  'vampire',
  'knight',
  'champion',
  'spirit',
] as const;

export type CastKey = (typeof CAST)[number];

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

export const ANIMALS_URL = 'rpg/sheets/animals.png';
export const EMOTES_URL = 'rpg/sheets/emotes.png';

/** Looks the player can choose from. */
export const PLAYER_LOOKS = ['boy', 'girl', 'redhead', 'blonde', 'curly', 'princess'] as const satisfies readonly CastKey[];

const KNOWN: ReadonlySet<string> = new Set(CAST);

export function isCast(key: string | null | undefined): key is CastKey {
  return !!key && KNOWN.has(key);
}
