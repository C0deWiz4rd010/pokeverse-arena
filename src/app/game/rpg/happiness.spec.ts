import { describe, expect, it } from 'vitest';
import { battleFriendship, befriend, friendXp, happinessOf, heartText, newlyTrusting } from './happiness';
import { makePartyMon } from './party';
import type { PartyMon } from './rpg-types';

const mon = (patch: Partial<PartyMon> = {}): PartyMon => ({ ...makePartyMon('golbat', 42, 20, 50), ...patch });

describe('friendship', () => {
  it('starts at 70 and stays within 0 and 255', () => {
    expect(happinessOf(mon())).toBe(70);
    expect(befriend(mon({ happiness: 250 }), 8).happiness).toBe(255);
    expect(befriend(mon({ happiness: 3 }), -10).happiness).toBe(0);
    const same = mon({ happiness: 255 });
    expect(befriend(same, 4)).toBe(same);
  });

  it('changes with a battle: win, level-up and fainting', () => {
    const won = { participated: true, won: true, levels: 0 };
    expect(happinessOf(battleFriendship(mon(), won))).toBe(72);
    expect(happinessOf(battleFriendship(mon({ happiness: 160 }), won))).toBe(161);
    expect(happinessOf(battleFriendship(mon(), { ...won, levels: 2 }))).toBe(78);
    expect(happinessOf(battleFriendship(mon({ currentHp: 0 }), won))).toBe(65);
    expect(happinessOf(battleFriendship(mon({ currentHp: 0, happiness: 200 }), won))).toBe(190);
    const bench = mon();
    expect(battleFriendship(bench, { ...won, participated: false })).toBe(bench);
  });

  it('gives trusting partners a tenth more XP', () => {
    expect(friendXp(mon({ happiness: 159 }), 105)).toBe(105);
    expect(friendXp(mon({ happiness: 160 }), 105)).toBe(115);
  });

  it('shows five hearts and reports who came to trust', () => {
    expect(heartText(160)).toBe('♥♥♥♡♡');
    expect(heartText(255)).toBe('♥♥♥♥♥');
    const a = mon({ uid: 'a', happiness: 159 });
    const b = mon({ uid: 'b', happiness: 170 });
    expect(newlyTrusting([a, b], [befriend(a, 2), befriend(b, 2)]).map((m) => m.uid)).toEqual(['a']);
  });
});
