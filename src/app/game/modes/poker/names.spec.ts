import { DE } from '../../../core/i18n/de.bundle';
import { BOSS_RULES, POKER_NAMES } from './names';

const tables = Object.values(POKER_NAMES).map((table) => Object.values(table));

describe('the names of Dex Poker', () => {
  it('are German too, and different within a table in both languages', () => {
    for (const names of [...tables, Object.values(BOSS_RULES)]) {
      const german = names.map((name) => DE[name]);
      expect(german).not.toContain(undefined);
      expect(new Set(names).size).toBe(names.length);
      expect(new Set(german).size).toBe(names.length);
    }
  });

  it('keep the rule of a boss short enough for one line on the table', () => {
    // Echo names a feature, Sleepy Charm a charm.
    const slot = (texts: readonly string[]) =>
      texts.reduce((a, b) => (b.length > a.length ? b : a));
    const german = (texts: readonly string[]) => texts.map((text) => DE[text]!);
    const features = Object.values(POKER_NAMES.feature);
    const charms = Object.values(POKER_NAMES.charm);
    for (const [boss, rule] of Object.entries(BOSS_RULES)) {
      const names = boss === 'echo' ? features : charms;
      expect(rule.replace('{0}', slot(names)).length, boss).toBeLessThanOrEqual(30);
      expect(DE[rule]!.replace('{0}', slot(german(names))).length, boss).toBeLessThanOrEqual(30);
    }
  });

  it('puts the sleeping charm after a colon, because some names are plural', () => {
    // "Leftovers is asleep" and "Überreste schläft" would be wrong.
    for (const rule of [BOSS_RULES.sleepy, DE[BOSS_RULES.sleepy]!])
      expect(rule).toMatch(/: \{0\}$/);
  });

  it('tells the whole rule of Tunnel Vision: the Scope Lens adds a third bonus, half too', () => {
    const rule = BOSS_RULES.tunnel;
    for (const text of [rule, DE[rule]!]) {
      expect(text).toMatch(/best/i);
      expect(text).toMatch(/hal[fb]/);
      expect(text).not.toMatch(/second|zweite/i);
    }
  });
});
