/** What everybody in the Adventure looks like: the player presets and every member of `CAST`. */
import { isCast, type CastKey, type PLAYER_LOOKS } from '../cast';
import { SKINS, type TrainerLook } from './look';

const [PORCELAIN, FAIR, WARM, TAN, BROWN, DEEP] = SKINS;

/** A plain trainer; every look below only names what differs. */
const BASE: TrainerLook = {
  skin: FAIR,
  hair: 'short',
  hairColor: '#6b4226',
  hat: 'none',
  hatColor: '#d8433f',
  top: 'jacket',
  topColor: '#d8433f',
  shirtColor: '#f4f1e8',
  legColor: '#3d5a8c',
  shoeColor: '#5a3a34',
  accent: '#e04848',
  pack: null,
  eyeColor: '#6b8fd8',
  eyes: 'open',
  mouth: 'smile',
  beard: false,
  glasses: false,
};

const look = (own: Partial<TrainerLook>): TrainerLook => Object.freeze({ ...BASE, ...own });

export const PRESET_LOOKS: Readonly<Record<(typeof PLAYER_LOOKS)[number], TrainerLook>> = {
  // Red: cap, jacket, yellow pack
  boy: look({ hat: 'cap', hairColor: '#5a3a28', topColor: '#e0423e', shirtColor: '#2f3340', legColor: '#4a6fb0', pack: '#f0c04a', mouth: 'grin' }),
  // Leaf: white sun hat, long hair, blue dress
  girl: look({ hat: 'sunhat', hatColor: '#f7f3e6', hair: 'long', hairColor: '#8a5230', accent: '#e0423e', top: 'dress', topColor: '#4fb0d8', legColor: FAIR, shoeColor: '#e8e4da', pack: '#f3e27a' }),
  // Ruby: red ponytail, turquoise jacket
  redhead: look({ hair: 'ponytail', hairColor: '#c8452e', accent: '#fbfaf4', topColor: '#2fa39a', shirtColor: '#2f3340', legColor: '#3a3448', shoeColor: '#c8452e', pack: '#e0a33a', eyeColor: '#4aa86a', mouth: 'grin' }),
  // Stella: blond twin tails, sunny jacket
  blonde: look({ skin: PORCELAIN, hair: 'twin', hairColor: '#ecc85a', accent: '#e86a8a', topColor: '#8a5ac8', shirtColor: '#ffffff', legColor: '#38446e', pack: '#e86a8a' }),
  // Max: curls, green tee, shorts
  curly: look({ skin: BROWN, hair: 'curly', hairColor: '#2a2028', top: 'tee', topColor: '#3f9c6a', shirtColor: '#f2e6c8', accent: '#f2e6c8', legColor: '#2f3a55', shorts: true, pack: '#d96f3a', eyeColor: '#8a5a34', mouth: 'grin' }),
  // Lilly: long dark hair, pink dress, headband
  princess: look({ skin: DEEP, hair: 'long', hairColor: '#241c26', hat: 'headband', hatColor: '#f0c04a', top: 'dress', topColor: '#e0609a', accent: '#ffe6a8', legColor: DEEP, shoeColor: '#c84f8e', eyeColor: '#a8703a' }),
};

const CAST_LOOKS: Readonly<Record<CastKey, TrainerLook>> = {
  ...PRESET_LOOKS,

  /* townsfolk */
  prof: look({ skin: WARM, hairColor: '#b4b0aa', top: 'coat', topColor: '#f6f5f0', shirtColor: '#c0584a', accent: '#8a7250', legColor: '#8a7250', glasses: true, eyes: 'happy' }),
  nurse: look({ hat: 'nurse', hatColor: '#fbfaf4', hair: 'twin', hairColor: '#f08aa8', accent: '#e0423e', top: 'dress', topColor: '#f7a8c0', legColor: FAIR, shoeColor: '#f4f1e8' }),
  clerk: look({ skin: TAN, hat: 'cap', hatColor: '#3f6fc0', hairColor: '#2c2a34', topColor: '#3f6fc0', shirtColor: '#ffffff', legColor: '#c8c0b0', accent: '#f0c04a', eyeColor: '#8a5a34' }),
  oldman: look({ skin: TAN, hat: 'sunhat', hatColor: '#d8b868', accent: '#3a6a9a', hair: 'short', hairColor: '#dcd8d4', beard: true, topColor: '#8a9a6a', shirtColor: '#d8d0b0', legColor: '#5a5648', eyes: 'happy', eyeColor: '#6a7a8a' }),
  granny: look({ skin: WARM, hair: 'bun', hairColor: '#cdc8d8', top: 'dress', topColor: '#8a5aa0', accent: '#e8c860', legColor: WARM, glasses: true, eyes: 'happy' }),
  gentleman: look({ hair: 'short', hairColor: '#e8e4e0', top: 'coat', topColor: '#5a3e34', shirtColor: '#f2ead8', accent: '#c8a040', legColor: '#3a3438', shoeColor: '#2c2430', beard: true, glasses: true, eyeColor: '#6a7a8a' }),
  cook: look({ skin: BROWN, hat: 'beanie', hatColor: '#f6f4ee', accent: '#f6f4ee', hairColor: '#241c26', top: 'coat', topColor: '#f4f1e8', shirtColor: '#d8d4c8', legColor: '#4a4a5a', eyeColor: '#5a3a28', eyes: 'happy', mouth: 'grin' }),
  gardener: look({ skin: TAN, hat: 'sunhat', hatColor: '#e8c870', accent: '#4a9a4a', hair: 'ponytail', hairColor: '#4a2e22', top: 'tee', topColor: '#d8c8a0', shirtColor: '#5a9a4a', legColor: '#5a7a3a', shoeColor: '#6a4a2a', eyeColor: '#4a8a4a' }),
  miner: look({ skin: TAN, hat: 'helmet', hatColor: '#e8b030', hair: 'short', hairColor: '#7a3e22', beard: true, topColor: '#8a7a68', shirtColor: '#c8603a', legColor: '#5a4a42', shoeColor: '#3a2c28', accent: '#f0c04a', pack: '#6a5a48', eyes: 'stern', eyeColor: '#6a4a2a', mouth: 'grin' }),

  /* trainers */
  rival: look({ hair: 'spiky', hairColor: '#d8913a', topColor: '#5a4a9c', shirtColor: '#2b2b38', legColor: '#4b4a5a', accent: '#f0c04a', eyes: 'stern' }),
  youngster: look({ hat: 'cap', hatColor: '#f0c830', accent: '#3f6fc0', hairColor: '#3a2a24', top: 'tee', topColor: '#4a90d8', shirtColor: '#ffffff', legColor: '#c89a58', shorts: true, shoeColor: '#d8433f', mouth: 'grin' }),
  lass: look({ hair: 'twin', hairColor: '#8a4a2a', accent: '#f0c04a', top: 'dress', topColor: '#e8604a', legColor: FAIR, shoeColor: '#8a3a3a', eyeColor: '#4aa86a' }),
  hiker: look({ skin: WARM, hat: 'sunhat', hatColor: '#a8814a', accent: '#6a4a2a', hairColor: '#5a3420', beard: true, topColor: '#8a5a34', shirtColor: '#e8d8a8', legColor: '#5c6a3a', pack: '#4c7a4a', mouth: 'grin', eyeColor: '#6a4a2a' }),
  // Coralie watches the coast
  scout: look({ skin: TAN, hat: 'cap', hatColor: '#f2ecd8', accent: '#2f8ac0', hair: 'ponytail', hairColor: '#a85a2a', top: 'tee', topColor: '#2f8ac0', shirtColor: '#fbfaf4', legColor: '#d8c490', shorts: true, pack: '#e0603a', eyeColor: '#3a7aa0' }),
  // Dune crosses the desert
  ranger: look({ skin: DEEP, hat: 'goggles', hatColor: '#c8b078', accent: '#f0a830', hair: 'short', hairColor: '#4a3020', top: 'coat', topColor: '#c8a868', shirtColor: '#8a5a34', legColor: '#6a5a3a', pack: '#7a5a34', eyes: 'stern', eyeColor: '#a8703a' }),
  // Silas, ace trainer of the pass
  fighter: look({ skin: TAN, hair: 'mohawk', hairColor: '#c83a34', top: 'jacket', topColor: '#2c2a38', shirtColor: '#d8433f', legColor: '#3a3848', shoeColor: '#d8433f', eyes: 'stern', mouth: 'grin', eyeColor: '#8a3a34' }),
  // Bruno, sailor
  boxer: look({ skin: BROWN, hat: 'cap', hatColor: '#f6f6fa', accent: '#2a4a8a', hair: 'short', hairColor: '#1e1a22', beard: true, top: 'tee', topColor: '#f4f4f8', shirtColor: '#2a4a8a', legColor: '#2a4a8a', shoeColor: '#2c2430', eyeColor: '#5a3a28', mouth: 'grin' }),
  // Delta, swimmer
  diver: look({ skin: WARM, hat: 'goggles', hatColor: '#2a5a8a', accent: '#6ae0e8', hair: 'bob', hairColor: '#2a6a7a', top: 'swim', topColor: '#1f7ac0', legColor: WARM, shoeColor: WARM, mouth: 'grin' }),
  skier: look({ hat: 'beanie', hatColor: '#d84a6a', accent: '#fbfaf4', hair: 'long', hairColor: '#e8c860', topColor: '#5ac0d8', shirtColor: '#fbfaf4', legColor: '#3a4a7a', pack: '#8a5ac8' }),
  // Manu, fisher
  monk: look({ skin: DEEP, hair: 'none', hat: 'sunhat', hatColor: '#c8a860', accent: '#c8483a', top: 'tee', topColor: '#e88a3a', shirtColor: '#f4f1e8', legColor: '#3a7a8a', shorts: true, eyeColor: '#5a3a28', mouth: 'grin', eyes: 'happy' }),
  // Lin, the champion's biggest fan
  noble: look({ skin: PORCELAIN, hair: 'curly', hairColor: '#e89ac0', hat: 'headband', hatColor: '#6a4ac0', top: 'dress', topColor: '#f0c04a', accent: '#6a4ac0', legColor: PORCELAIN, shoeColor: '#6a4ac0', eyes: 'happy', mouth: 'grin' }),
  // Mira, who hides in the snow
  mage: look({ skin: PORCELAIN, hat: 'hood', hatColor: '#dce8f8', hair: 'long', hairColor: '#8a7ac8', top: 'coat', topColor: '#dce8f8', shirtColor: '#8a7ac8', accent: '#8a7ac8', legColor: '#4a4a7a', shoeColor: '#4a4a7a', eyeColor: '#7a5ac8' }),
  // Roxie, picnicker
  spark: look({ skin: WARM, hair: 'curly', hairColor: '#c86a2a', hat: 'headband', hatColor: '#f8d838', top: 'tee', topColor: '#f8d838', shirtColor: '#3a3448', accent: '#3a3448', legColor: '#4a78b0', shorts: true, pack: '#e86a8a', eyeColor: '#4aa86a', mouth: 'grin' }),
  // Vala, leader of the fist
  ember: look({ skin: TAN, hair: 'ponytail', hairColor: '#2a1e24', hat: 'headband', hatColor: '#e0482e', accent: '#2c2430', top: 'robe', topColor: '#e8782e', shirtColor: '#f4f1e8', legColor: '#f4f1e8', shoeColor: '#2c2430', eyes: 'stern', eyeColor: '#c85a2a', mouth: 'grin' }),
  // Noor, who reads minds
  shadow: look({ skin: BROWN, hair: 'bob', hairColor: '#8a5ab8', top: 'coat', topColor: '#3a2c58', shirtColor: '#c86ad8', accent: '#c86ad8', legColor: '#2a2440', shoeColor: '#2a2440', eyes: 'stern', eyeColor: '#c86ad8', mouth: 'flat' }),
  // Sam, bug catcher
  frog: look({ hat: 'sunhat', hatColor: '#e8d890', accent: '#3a8a3a', hairColor: '#2e2420', top: 'tee', topColor: '#7ac04a', shirtColor: '#f4f1e8', legColor: '#8a6a3a', shorts: true, pack: '#3a8a5a', glasses: true, mouth: 'grin', eyeColor: '#5a3a28' }),

  // Jonas, who sleeps under the stars
  camper: look({ hat: 'cap', hatColor: '#6aa84a', top: 'tee', topColor: '#e8823a', shorts: true, pack: '#3f9a6a' }),
  angler: look({ hat: 'sunhat', hatColor: '#3f9a6a', hair: 'ponytail', hairColor: '#c98a3a', topColor: '#4fb0d8' }),
  sailor: look({ hat: 'beanie', hatColor: '#3b66b8', hairColor: '#e8c45a', top: 'tee', topColor: '#f4f0e8', shirtColor: '#3b66b8' }),
  dancer: look({ hair: 'bun', hairColor: '#c84f8a', top: 'dress', topColor: '#c84f8a', legColor: FAIR, eyes: 'happy' }),
  astronomer: look({ hat: 'hood', hatColor: '#2c2a3e', top: 'robe', topColor: '#5a4a9e', accent: '#f0b838', glasses: true }),
  collector: look({ hair: 'curly', hairColor: '#e8e4f0', top: 'coat', topColor: '#8a5a32', glasses: true, beard: true }),
  psychic: look({ hair: 'long', hairColor: '#3f8f6a', hat: 'headband', hatColor: '#8a5ac0', top: 'robe', topColor: '#8a5ac0' }),

  /* leaders, league, legends */
  // Chitin, the swarm keeper
  leader: look({ skin: WARM, hat: 'goggles', hatColor: '#3a4a2a', accent: '#f0e040', hair: 'spiky', hairColor: '#4a9a3a', top: 'coat', topColor: '#8ab83a', shirtColor: '#3a4a2a', legColor: '#3a4a2a', shoeColor: '#2c3420', eyeColor: '#b83a3a', mouth: 'grin' }),
  // Nerida, leader of the tide
  shaman: look({ skin: DEEP, hair: 'long', hairColor: '#3ab8c8', hat: 'headband', hatColor: '#f4f1e8', top: 'robe', topColor: '#2a6ab8', shirtColor: '#a8e8f0', accent: '#a8e8f0', legColor: '#1e4a80', shoeColor: '#1e3a6a', eyeColor: '#3ab8c8' }),
  tengu: look({ skin: WARM, hat: 'goggles', hatColor: '#8a3a2a', accent: '#8ad8f8', hair: 'spiky', hairColor: '#e8e4f0', top: 'jacket', topColor: '#a85a34', shirtColor: '#f4f1e8', legColor: '#4a4a5a', pack: '#c8483a', mouth: 'grin' }),
  // Kael of the League: rock and sea
  sultan: look({ skin: BROWN, hair: 'mohawk', hairColor: '#a83a22', beard: true, top: 'robe', topColor: '#9a3a2e', shirtColor: '#2c2430', accent: '#e8b848', legColor: '#3a2c34', shoeColor: '#2c2430', eyes: 'stern', eyeColor: '#e8a030', mouth: 'grin' }),
  // Rin of the League: dreams
  vampire: look({ skin: PORCELAIN, hair: 'long', hairColor: '#2a2040', hat: 'crown', hatColor: '#b8b0d8', top: 'robe', topColor: '#7a3a9a', shirtColor: '#f0d0f0', accent: '#f078c0', legColor: '#3a2050', shoeColor: '#2a1838', eyes: 'stern', eyeColor: '#e05ac0', mouth: 'flat' }),
  // Sol, who guards the gate
  knight: look({ skin: TAN, hat: 'helmet', hatColor: '#9aa4b8', hair: 'short', hairColor: '#3a2e2a', top: 'coat', topColor: '#2e3e6a', shirtColor: '#c8ccd8', accent: '#e8b848', legColor: '#232a44', shoeColor: '#1e1c2a', glasses: false, beard: true, eyes: 'stern', mouth: 'flat' }),
  // Aria
  champion: look({ hair: 'long', hairColor: '#f0ecf8', hat: 'crown', hatColor: '#f0c040', top: 'coat', topColor: '#8a2038', shirtColor: '#f0c040', accent: '#f0c040', legColor: '#2a2238', shoeColor: '#f0c040', eyes: 'stern', eyeColor: '#e0a030' }),
  spirit: look({ skin: PORCELAIN, hat: 'hood', hatColor: '#a8e0d8', hair: 'long', hairColor: '#f0fcf8', top: 'robe', topColor: '#c8f0e8', shirtColor: '#f8fffc', accent: '#58b8b0', legColor: '#88c8c0', shoeColor: '#68a8a0', eyes: 'happy', eyeColor: '#38a8a0' }),
};

/** The look behind a sprite key; anything unknown is drawn as the first player preset. */
export function lookFor(key: string): TrainerLook {
  return isCast(key) ? CAST_LOOKS[key] : PRESET_LOOKS.boy;
}
