import { describe, expect, it } from 'vitest';
import { DATA } from '../../game/modes/hatchery/hatchery.testing';
import { LEVEL_POINTS } from '../../game/modes/hatchery/score';
import { pickSize, startHatchery } from '../../game/modes/hatchery/start';
import { GIFT_TEXTS, newGifts, openGifts } from './gift-words';

describe('the gifts in words', () => {
  it('say what the rules give', () => {
    const at = (level: number) => startHatchery('hatchery:free:gifts', { weeks: 12, level }, DATA);
    const [offer, money, pick, offerMore, bracer] = GIFT_TEXTS;
    expect(GIFT_TEXTS).toHaveLength(LEVEL_POINTS.length);
    expect(offer).toContain(` ${at(1).offer.length} `);
    expect(money).toContain(` ${at(2).money} `);
    expect([pickSize({ level: 3 }), pick]).toEqual([7, 'Seven Pokémon come along.']);
    expect(offerMore).toContain(` ${at(4).offer.length} `);
    expect([at(5).owned.bracer, bracer]).toEqual([true, expect.stringContaining('Power Bracer')]);
  });

  it('list what is open, with the bigger choice instead of the smaller one', () => {
    expect(openGifts(0)).toEqual([]);
    expect(openGifts(3)).toEqual(GIFT_TEXTS.slice(0, 3));
    expect(openGifts(5)).toEqual(GIFT_TEXTS.slice(1));
  });

  it('tell what a run has opened, also more than one', () => {
    expect(newGifts(1499, 1499)).toEqual([]);
    expect(newGifts(1500, 1)).toEqual([GIFT_TEXTS[0]]);
    expect(newGifts(1600, 50)).toEqual([]);
    expect(newGifts(4100, 2700)).toEqual(GIFT_TEXTS.slice(0, 2));
  });
});
