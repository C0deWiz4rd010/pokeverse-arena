/** The twelve clients. They have faces but no names, so none of them is somebody of the games. */
import { SKINS, type TrainerLook } from '../../game/rpg/trainer/look';

const [PORCELAIN, FAIR, WARM, TAN, BROWN, DEEP] = SKINS;

const PLAIN: TrainerLook = {
  skin: FAIR,
  hair: 'short',
  hairColor: '#5b3a24',
  hat: 'none',
  hatColor: '#c94f4f',
  top: 'tee',
  topColor: '#4f86c9',
  shirtColor: '#f4f1e8',
  legColor: '#3c4664',
  shoeColor: '#2d2a33',
  accent: '#f2c14e',
  pack: null,
  eyeColor: '#2f3a4a',
  eyes: 'open',
  mouth: 'smile',
  beard: false,
  glasses: false,
};
const look = (own: Partial<TrainerLook>): TrainerLook => ({ ...PLAIN, ...own });

/** By `Order.client`. */
export const CLIENT_LOOKS: readonly TrainerLook[] = [
  look({ hair: 'bun', hairColor: '#b9b6b0', glasses: true, top: 'dress', topColor: '#8a6bb8' }),
  look({ skin: BROWN, hair: 'curly', hairColor: '#221a18', topColor: '#e0803c', eyes: 'happy' }),
  look({
    hat: 'sunhat',
    hatColor: '#e3c26a',
    hair: 'long',
    hairColor: '#a8562e',
    topColor: '#5a9e5c',
  }),
  look({ skin: WARM, beard: true, hairColor: '#3a2a20', top: 'coat', topColor: '#7a5a3c' }),
  look({ skin: PORCELAIN, hair: 'twin', hairColor: '#e08a3c', topColor: '#d9618c', eyes: 'happy' }),
  look({ skin: DEEP, hair: 'none', top: 'jacket', topColor: '#2f8f8a', mouth: 'grin' }),
  look({ hat: 'cap', hatColor: '#3f7fd0', hair: 'spiky', hairColor: '#d8b04a', mouth: 'grin' }),
  look({ skin: TAN, hair: 'ponytail', hairColor: '#1f1c22', top: 'robe', topColor: '#c04a55' }),
  look({
    hat: 'beanie',
    hatColor: '#4aa07a',
    hairColor: '#7a4a2a',
    glasses: true,
    topColor: '#555b78',
  }),
  look({ skin: BROWN, hair: 'bob', hairColor: '#4a2333', topColor: '#f0b93a', eyes: 'happy' }),
  look({ skin: PORCELAIN, hairColor: '#dcdad2', beard: true, top: 'jacket', topColor: '#465a8a' }),
  look({ skin: TAN, hair: 'curly', hairColor: '#6e2f1c', hat: 'headband', hatColor: '#e25c5c' }),
];
