import { describe, expect, it } from 'vitest';
import { battleReport, type BattleReport } from './events';
import {
  EMPTY_JOURNAL,
  addBattle,
  addToJournal,
  asJournal,
  dayStat,
  foughtOn,
  totals,
  type Journal,
} from './journal';

const DAY = '2026-12-23';

const report = (o: Partial<BattleReport> = {}): BattleReport => ({
  kind: 'battle',
  mode: 'quick',
  won: true,
  wild: false,
  turns: 5,
  used: [6],
  usedTypes: ['fire', 'flying'],
  foes: [9],
  foeTypes: ['water'],
  ...o,
});

/** `count` battles, one per day from 1 January 2026 on. */
function daily(count: number, o: Partial<BattleReport> = {}): Journal {
  let journal = EMPTY_JOURNAL;
  for (let i = 0; i < count; i++) {
    const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    journal = addBattle(journal, report({ turns: i, ...o }), day);
  }
  return journal;
}

/** What a reload reads back. */
const reload = (journal: Journal) => asJournal(JSON.parse(JSON.stringify(journal)));

describe('battleReport', () => {
  it('takes ids and types from the Pokémon that were on the field', () => {
    const charizard = { id: 6, types: ['fire', 'flying'] as const };
    const squirtle = { id: 7, types: ['water'] as const };
    expect(
      battleReport({ mode: 'arena', won: false, turns: 3, used: [charizard], foes: [squirtle] }),
    ).toEqual(
      report({ mode: 'arena', won: false, turns: 3, foes: [7], usedTypes: ['fire', 'flying'] }),
    );
  });
});

describe('addBattle', () => {
  it('counts battles and wins per mode and in all', () => {
    let j = addBattle(EMPTY_JOURNAL, report(), DAY);
    j = addBattle(j, report({ won: false }), DAY);
    j = addBattle(j, report({ mode: 'spire' }), DAY);
    expect(j.modes).toEqual({ quick: { n: 2, w: 1 }, spire: { n: 1, w: 1 } });
    expect(totals(j)).toEqual({ n: 3, w: 2 });
    expect(totals(EMPTY_JOURNAL)).toEqual({ n: 0, w: 0 });
  });

  it('remembers the first day it counted, also after the clock was set back', () => {
    let j = addBattle(EMPTY_JOURNAL, report(), DAY);
    j = addBattle(j, report(), '2026-12-25');
    expect(j.since).toBe(DAY);
    expect(addBattle(j, report(), '2026-12-01').since).toBe('2026-12-01');
  });

  it('counts each type of the opponents once per battle', () => {
    const j = addBattle(
      EMPTY_JOURNAL,
      report({ won: false, foeTypes: ['water', 'ice', 'water'] }),
      DAY,
    );
    expect(j.vsType).toEqual({ water: { n: 1, w: 0 }, ice: { n: 1, w: 0 } });
  });

  it('counts wins in a row and keeps the best run', () => {
    let j = daily(3);
    expect(j).toMatchObject({ streak: 3, best: 3 });
    j = addBattle(j, report({ won: false }), DAY);
    j = addBattle(j, report(), DAY);
    expect(j).toMatchObject({ streak: 1, best: 3 });
  });

  it('keeps wild battles out of the last battles and the streak', () => {
    const before = addBattle(EMPTY_JOURNAL, report(), DAY);
    const j = addBattle(before, report({ mode: 'adventure', wild: true, won: false }), DAY);
    expect(j.modes.adventure).toEqual({ n: 1, w: 0 });
    expect(j.days[0]).toMatchObject({ n: 2, w: 1, modes: ['quick', 'adventure'] });
    expect(j.recent).toEqual(before.recent);
    expect(j.streak).toBe(1);
  });

  it('leaves out ids of forms and fusions, but not their types', () => {
    const j = addBattle(
      EMPTY_JOURNAL,
      report({ used: [10034, 60009, 6, 6], usedTypes: ['dragon'], foes: [0, 1026, 25] }),
      DAY,
    );
    expect(j.recent[0]).toMatchObject({ used: [6], foes: [25] });
    expect(j.days[0]!.used).toEqual([6]);
    expect(j.days[0]!.types).toBeGreaterThan(0);
  });

  it('collects one entry per day', () => {
    let j = addBattle(EMPTY_JOURNAL, report({ usedTypes: ['normal'] }), DAY);
    j = addBattle(j, report({ won: false, used: [1, 6], usedTypes: ['fire'] }), DAY);
    j = addBattle(j, report(), '2026-12-22');
    expect(j.days.map((d) => d.d)).toEqual(['2026-12-22', DAY]);
    // Normal and Fire are the first two types.
    expect(j.days[1]).toEqual({
      d: DAY,
      n: 2,
      w: 1,
      modes: ['quick'],
      types: 0b11,
      used: [6, 1],
      c: 0,
      acts: [],
    });
  });

  it('knows which modes were fought on a day', () => {
    const j = addBattle(daily(2), report({ mode: 'daily' }), DAY);
    expect(foughtOn(j, 'daily', DAY)).toBe(true);
    expect(foughtOn(j, 'quick', DAY)).toBe(false);
    expect(foughtOn(j, 'daily', '2026-01-01')).toBe(false);
  });

  it('stays small: 30 battles, 35 days', () => {
    const team = Array.from({ length: 40 }, (_, i) => i + 1);
    const j = daily(60, { used: team, foes: team });
    expect(j.recent).toHaveLength(30);
    expect(j.recent[0]!.turns).toBe(59);
    expect(j.recent[0]!.used).toHaveLength(6);
    expect(j.days).toHaveLength(35);
    expect(j.days.at(-1)!.d).toBe('2026-03-01');
    expect(j.days[0]!.used).toHaveLength(30);
    expect(j.modes.quick).toEqual({ n: 60, w: 60 });
    expect(JSON.stringify(j).length).toBeLessThan(12_000);
  });
});

describe('addToJournal', () => {
  const caught = { kind: 'catch', dex: 25 } as const;
  const contest = { kind: 'activity', what: 'contest' } as const;

  it('counts every catch of a day next to its battles', () => {
    let j = addToJournal(EMPTY_JOURNAL, caught, DAY);
    j = addToJournal(j, report(), DAY);
    j = addToJournal(j, caught, DAY);
    // A form has an id of its own and is still a catch.
    j = addToJournal(j, { kind: 'catch', dex: 10_100 }, DAY);
    expect(dayStat(j, DAY)).toMatchObject({ n: 1, w: 1, modes: ['quick'], c: 3 });
    expect(totals(j)).toEqual({ n: 1, w: 1 });
    expect(j.since).toBe(DAY);
  });

  it('notes an activity once per day', () => {
    const once = addToJournal(EMPTY_JOURNAL, contest, DAY);
    expect(addToJournal(once, contest, DAY)).toBe(once);
    let j = addToJournal(once, { kind: 'activity', what: 'daybook' }, DAY);
    j = addToJournal(j, contest, '2026-12-24');
    expect(j.days.map((day) => day.acts)).toEqual([['contest', 'daybook'], ['contest']]);
    expect(dayStat(j, '2026-12-25')).toMatchObject({ n: 0, c: 0, acts: [] });
  });

  it('leaves visits and evolutions to the species log', () => {
    expect(addToJournal(EMPTY_JOURNAL, { kind: 'seen', dex: 1 }, DAY)).toBe(EMPTY_JOURNAL);
    expect(addToJournal(EMPTY_JOURNAL, { kind: 'evolve', to: 2 }, DAY)).toBe(EMPTY_JOURNAL);
  });
});

describe('asJournal', () => {
  it('reads days written before catches and activities counted', () => {
    const old = { d: DAY, n: 2, w: 1, modes: ['quick'], types: 1, used: [6] };
    expect(asJournal({ since: DAY, days: [old] })!.days).toEqual([{ ...old, c: 0, acts: [] }]);
  });

  it('takes a finished safari next to what an older diary holds', () => {
    const old = { d: DAY, n: 1, w: 1, modes: ['quick'], c: 2, acts: ['daybook'] };
    const j = asJournal({ since: DAY, days: [old] })!;
    const next = addToJournal(j, { kind: 'activity', what: 'safari' }, DAY);
    expect(dayStat(next, DAY)).toMatchObject({ n: 1, c: 2, acts: ['daybook', 'safari'] });
    expect(reload(next)).toEqual(next);
  });

  it('takes a finished Dex Poker next to what an older diary holds', () => {
    const old = { d: DAY, n: 1, w: 1, modes: ['quick'], c: 2, acts: ['safari'] };
    const j = asJournal({ since: DAY, days: [old] })!;
    const next = addToJournal(j, { kind: 'activity', what: 'poker' }, DAY);
    expect(dayStat(next, DAY)).toMatchObject({ n: 1, c: 2, acts: ['safari', 'poker'] });
    expect(reload(next)).toEqual(next);
  });

  it('takes a finished run of the Hatchery next to what an older diary holds', () => {
    const old = { d: DAY, n: 1, w: 1, modes: ['quick'], c: 2, acts: ['safari', 'poker'] };
    const j = asJournal({ since: DAY, days: [old] })!;
    const next = addToJournal(j, { kind: 'activity', what: 'hatchery' }, DAY);
    expect(dayStat(next, DAY)).toMatchObject({ n: 1, c: 2, acts: ['safari', 'poker', 'hatchery'] });
    expect(reload(next)).toEqual(next);
  });

  it('takes a finished run of Rift Hunter next to what an older diary holds', () => {
    const old = { d: DAY, n: 1, w: 1, modes: ['quick'], c: 2, acts: ['poker', 'hatchery'] };
    const j = asJournal({ since: DAY, days: [old] })!;
    const next = addToJournal(j, { kind: 'activity', what: 'rift' }, DAY);
    expect(dayStat(next, DAY)).toMatchObject({ n: 1, c: 2, acts: ['poker', 'hatchery', 'rift'] });
    expect(reload(next)).toEqual(next);
  });

  it('reads back catches and activities, without what it does not know', () => {
    const day = { d: DAY, c: 4, acts: ['contest', 'chess', 'contest', 7] };
    const j = asJournal({ days: [day, { d: '2026-12-22', c: -1, acts: 'x' }] })!;
    expect(j.days).toMatchObject([
      { d: '2026-12-22', c: 0, acts: [] },
      { d: DAY, n: 0, c: 4, acts: ['contest'] },
    ]);
    expect(reload(j)).toEqual(j);
  });

  it('reads back what was written', () => {
    const j = daily(40, { won: false });
    expect(reload(j)).toEqual(j);
  });

  it('refuses what is not a diary at all', () => {
    for (const bad of [null, 5, 'x', []]) expect(asJournal(bad)).toBeUndefined();
    expect(asJournal({})).toEqual(EMPTY_JOURNAL);
  });

  it('empties a damaged field and keeps the rest', () => {
    const j = daily(3);
    expect(asJournal({ ...j, recent: 'x' })).toEqual({ ...j, recent: [] });
    expect(asJournal({ ...j, modes: null, streak: -1 })).toEqual({ ...j, modes: {}, streak: 0 });
  });

  it('repairs a lost start from the oldest day it still knows', () => {
    const j = { ...daily(3), since: 'yesterday' };
    expect(asJournal(j)!.since).toBe('2026-01-01');
    expect(asJournal({ ...j, days: 'x' })!.since).toBe('2026-01-01');
    expect(asJournal({ ...j, recent: 'x' })!.since).toBe('2026-01-01');
    expect(asJournal({ ...j, days: 'x', recent: 'x' })!.since).toBe('');
  });

  it('drops damaged entries and unknown names one by one', () => {
    const entry = { d: DAY, m: 'quick', won: true, turns: 2, used: [6], foes: [9] };
    const day = { d: DAY, n: 2, w: 9, modes: ['quick', 'poker'], types: 1e9, used: [6, 'x', 5000] };
    const j = asJournal({
      since: DAY,
      recent: [entry, { ...entry, d: '2026-99-99' }, { ...entry, m: 'poker' }, null, 7],
      modes: { quick: { n: 2, w: 5 }, poker: { n: 1, w: 1 }, arena: { n: 'x', w: 0 }, spire: 3 },
      vsType: { fire: { n: 1e300, w: 1 }, sound: { n: 1, w: 1 } },
      days: [day, day, { d: 'x' }],
    })!;
    expect(j.recent).toEqual([entry]);
    expect(j.modes).toEqual({ quick: { n: 2, w: 2 } });
    expect(j.vsType).toEqual({ fire: { n: 999_999, w: 1 } });
    expect(j.days).toHaveLength(1);
    expect(j.days[0]).toMatchObject({ d: DAY, modes: ['quick'], used: [6] });
    expect(j.days[0]!.types).toBeLessThan(2 ** 18);
    expect(j.best).toBe(0);
  });

  it('cuts oversized lists', () => {
    const entry = { d: DAY, m: 'quick', won: true, turns: 2, used: [], foes: [] };
    const j = asJournal({ recent: Array.from({ length: 4000 }, () => entry) })!;
    expect(j.recent).toHaveLength(30);
  });
});
