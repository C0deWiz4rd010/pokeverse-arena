import { DE } from '../../../core/i18n/de';
import { I18nNumber, I18nText, interpolate, plainResolver } from '../../../core/i18n/i18n-params';
import { leaveTraces } from '../../../game/rift/boon-attacks';
import { SOURCE } from '../../../game/rift/boon-moves';
import {
  BOON_IDS,
  BOON_VALUES,
  DODGE_BOON_EVERY,
  FAMILIES,
  partOf,
} from '../../../game/rift/boons';
import { TICK_RATE } from '../../../game/rift/fixed';
import { encodeInput } from '../../../game/rift/input';
import { ITEM_IDS, ITEM_VALUES } from '../../../game/rift/items';
import type { BoonId, FamilyId } from '../../../game/rift/types';
import { stepWorld } from '../../../game/rift/world';
import { demoBuild, demoHero, demoWorld } from '../demo';
import {
  FAMILY_NAMES,
  ITEM_NAMES,
  PART_NAMES,
  boonText,
  healText,
  itemText,
  offerText,
  setText,
} from './offer-text';

const RANKS = [1, 2] as const;
const FAMILY_SIGNS = ['flame', 'zap', 'snowflake', 'droplet', 'leaf', 'gem'];

const en = (text: I18nText): string => interpolate(text.text, text.params);
const inGerman = (value: unknown, slot: string): string | undefined =>
  value instanceof I18nNumber
    ? new Intl.NumberFormat('de', value.options).format(value.value)
    : plainResolver(value, slot);
const de = (text: I18nText): string => interpolate(DE[text.text] ?? '', text.params, inGerman);
const pauseOf = (id: BoonId): I18nText | null => offerText({ t: 'boon', id, rank: 1 }).limit;

/** Every sentence that a card can show. */
const SENTENCES: readonly (readonly [string, I18nText])[] = [
  ...BOON_IDS.flatMap((id) => RANKS.map((rank) => [`${id} ★${rank}`, boonText(id, rank)] as const)),
  ...FAMILIES.flatMap((family) =>
    ([2, 4] as const).map((size) => [`${family} ${size}`, setText(family, size)] as const),
  ),
  ...ITEM_IDS.map((id) => [id, itemText(id)] as const),
  ['heal', healText(37, 54, 138).text],
  ['HP after the heal', healText(37, 54, 138).limit!],
  ['pause of the dodge', pauseOf('fire-dodge')!],
];

/** One of something, called as if it were many. "Attack 1 hits" is a name and what it does. */
const WRONG_PLURAL =
  /(?<![\d.,]|[Aa]ttack )1 (?:more |weitere )?(?:seconds|steps|tiles|foes|hits|Sekunden|Stufen|Felder|Gegner\b|Treffer\b)/;

describe('the sentences on the cards', () => {
  it('are there for all boons at both ranks, all sets, all items and the heal', () => {
    expect(SENTENCES).toHaveLength(24 * 2 + 12 + 8 + 2 + 1);
  });

  it.each(SENTENCES)('%s is a whole sentence in both languages', (_, text) => {
    expect(DE[text.text], text.text).toBeTruthy();
    for (const one of [en(text), de(text)]) {
      expect(one).toMatch(/^\p{Lu}.*\.$/u);
      expect(one).not.toMatch(/[{}]|undefined|NaN/);
      expect(one).not.toMatch(WRONG_PLURAL);
      expect(one.length).toBeLessThan(105);
    }
  });

  it.each(SENTENCES)('%s shows all its numbers in both languages', (_, text) => {
    const params = text.params as readonly unknown[];
    expect(params.length).toBeGreaterThan(0);
    const numbers = (one: string) => one.match(/\d+(?:[.,]\d+)?/g) ?? [];
    // "your next hit" says the one in words.
    if (/next hit /.test(text.text)) return;
    for (const value of params) {
      expect(numbers(en(text))).toContain(plainResolver(value, ''));
      expect(numbers(de(text))).toContain(inGerman(value, ''));
    }
  });

  it('would find a wrong plural', () => {
    for (const wrong of ['for 1 seconds.', 'für 1 Sekunden.', 'to 1 more foes.', 'um 1 Stufen'])
      expect(wrong).toMatch(WRONG_PLURAL);
    for (const right of ['for 1 second.', '1.1 seconds', '1,1 Sekunden', '11 Sekunden'])
      expect(right).not.toMatch(WRONG_PLURAL);
  });

  it('say "maximum" wherever a share of the HP is meant', () => {
    for (const [name, text] of SENTENCES) {
      if (/% of your (?!maximum HP)/.test(en(text))) throw new Error(name);
      if (/% Deiner (?!maximalen KP)/.test(de(text))) throw new Error(name);
    }
  });

  it('talk to "Du" in German, with a capital letter', () => {
    for (const [name, text] of SENTENCES) {
      expect(de(text), name).not.toMatch(/\b(du|dir|dich|dein\w*)\b/);
    }
  });

  it('tell the two ranks of a boon apart', () => {
    for (const id of BOON_IDS) expect(en(boonText(id, 1)), id).not.toBe(en(boonText(id, 2)));
  });

  it('take their numbers from the tables', () => {
    const percent = ['fire-first', 'fire-passive', 'electric-passive', 'rock-passive'] as const;
    for (const id of percent) {
      for (const rank of RANKS)
        expect(en(boonText(id, rank))).toContain(`${BOON_VALUES[id][rank - 1]}%`);
    }
    expect(en(itemText('life-orb'))).toContain(`${ITEM_VALUES['life-orb']}%`);
  });

  /** Ticks, hundredths and pushes are nothing a player knows. */
  it('turn the units of the rules into seconds, HP and tiles', () => {
    for (const id of ['rock-others', 'grass-others'] as const) {
      for (const rank of RANKS) {
        const seconds = Math.round((BOON_VALUES[id][rank - 1]! / 60) * 10) / 10;
        const [second, sekunde] = seconds === 1 ? ['second', 'Sekunde'] : ['seconds', 'Sekunden'];
        expect(en(boonText(id, rank))).toContain(` ${seconds} ${second}.`);
        const german = String(seconds).replace('.', ',');
        expect(de(boonText(id, rank))).toContain(` ${german} ${sekunde}.`);
      }
    }
    for (const rank of RANKS) {
      const healed = BOON_VALUES['grass-first'][rank - 1]!;
      expect(en(boonText('grass-first', rank))).toBe(
        `For every 100 foes that attack 1 hits, you get back ${healed} HP.`,
      );
      expect(de(boonText('grass-first', rank))).toBe(
        `Für je 100 Gegner, die Attacke 1 trifft, bekommst Du ${healed} KP zurück.`,
      );
    }
    expect(en(boonText('water-first', 1))).toMatch(/ \d(\.\d)? tiles/);
    expect(en(itemText('leftovers'))).toContain('Every 10 seconds');
  });

  it('promise only what the level of risk leaves of a heal', () => {
    for (const risk of [0, 3] as const) {
      expect(boonText('grass-first', 2, risk)).toEqual(boonText('grass-first', 2));
      for (const id of ITEM_IDS) expect(itemText(id, risk)).toEqual(itemText(id));
    }
    for (const risk of [4, 5] as const) {
      expect(en(boonText('grass-first', 2, risk))).toContain('you get back 3 HP.');
      expect(en(itemText('leftovers', risk))).toContain('you get back 0.5% of');
      expect(de(itemText('leftovers', risk))).toContain('0,5');
      expect(en(itemText('shell-bell', risk))).toContain('1 HP for every 1200 damage');
      // Nothing else on any card is a heal.
      const others = ITEM_IDS.filter((id) => id !== 'leftovers' && id !== 'shell-bell');
      for (const id of others) expect(itemText(id, risk)).toEqual(itemText(id));
    }
  });

  /** A boss room has no waves, so somebody could think that the shield is not there. */
  it('say that the shield of the Rock set is there against bosses too', () => {
    expect(en(setText('rock', 2))).toContain('and every boss fight');
    expect(de(setText('rock', 2))).toContain('und jedes Bosskampfs');
  });

  /** Next to a card with one strong hit, the power of a patch alone would look like nothing. */
  it('tell how often patches and trails hit', () => {
    const w = demoWorld(0, 0, demoHero(25, demoBuild('fire-dodge,grass-dodge')));
    leaveTraces(w, 0);
    const pulse = (source: number) => w.area.every[w.area.source.indexOf(source)];
    expect([pulse(SOURCE.fireTrail), pulse(SOURCE.seedPatch)]).toEqual(
      Array(2).fill(TICK_RATE / 2),
    );
    for (const id of ['fire-dodge', 'grass-dodge'] as const) {
      expect(en(boonText(id, 1))).toContain('every half second');
      expect(de(boonText(id, 1))).toContain('jede halbe Sekunde');
    }
  });

  it('tell that the fire of attacks 2 to 4 hits only once', () => {
    const w = demoWorld(0, 0, demoHero(25, demoBuild('fire-others')));
    const attack2 = encodeInput({ angle: 0, moving: false, dodge: false, attacks: 0b10 });
    const fire = () => w.area.source.indexOf(SOURCE.firePatch);
    for (let tick = 0; tick < 60 && fire() < 0; tick++) stepWorld(w, attack2);
    expect(fire()).toBeGreaterThanOrEqual(0);
    // It has just hit, and what is left of it is shorter than the time to the next pulse.
    expect(w.area.active[fire()]).toBeLessThan(w.area.every[fire()]!);
    for (const rank of RANKS) {
      expect(en(boonText('fire-others', rank))).toContain('hits once');
      expect(de(boonText('fire-others', rank))).toContain('einmal mit Stärke');
    }
  });

  it('tell for every boon of the dodge, and only there, how long they pause', () => {
    const seconds = DODGE_BOON_EVERY / TICK_RATE;
    for (const id of BOON_IDS) {
      const pause = pauseOf(id);
      if (partOf(id) !== 'dodge') expect(pause, id).toBeNull();
      else {
        expect(en(pause!)).toBe(`Works at most every ${seconds} seconds.`);
        expect(de(pause!)).toBe(`Wirkt höchstens alle ${seconds} Sekunden.`);
      }
    }
    expect(offerText({ t: 'item', id: 'leftovers' }).limit).toBeNull();
  });

  it('tell what a heal really gives, or that it gives nothing', () => {
    const { text, limit } = healText(37, 54, 138);
    expect([en(text), en(limit!)]).toEqual(['You get back 37 HP.', 'Then you have 91 of 138 HP.']);
    expect([de(text), de(limit!)]).toEqual([
      'Du bekommst 37 KP zurück.',
      'Dann hast Du 91 von 138 KP.',
    ]);
    const none = healText(0, 138, 138);
    expect([de(none.text), none.limit]).toEqual(['Deine KP sind voll.', null]);
  });
});

describe('the names on the cards', () => {
  it('are German too', () => {
    const names = [FAMILY_NAMES, PART_NAMES, ITEM_NAMES].flatMap((list) => Object.values(list));
    expect(names).toHaveLength(6 + 4 + 8);
    expect([...names, 'Healing'].filter((name) => !DE[name])).toEqual([]);
    // As in the games.
    expect(DE['Shell Bell']).toBe('Muschelglocke');
  });

  it('give every family and item a sign of its own', () => {
    const boons = FAMILIES.map(
      (family: FamilyId) => offerText({ t: 'boon', id: `${family}-first`, rank: 1 }).icon,
    );
    expect(boons).toEqual(FAMILY_SIGNS);
    const items = ITEM_IDS.map((id) => offerText({ t: 'item', id }).icon);
    const all = [...boons, ...items, healText(1, 1, 2).icon];
    expect(new Set(all).size).toBe(all.length);
  });

  it('say where a boon works', () => {
    expect(offerText({ t: 'boon', id: 'ice-others', rank: 1 })).toMatchObject({
      name: 'Ice',
      part: 'Attacks 2 to 4',
    });
    expect(offerText({ t: 'item', id: 'leftovers' }).part).toBeNull();
  });
});
