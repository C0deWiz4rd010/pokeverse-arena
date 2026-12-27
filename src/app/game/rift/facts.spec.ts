import { bankRun } from './bank';
import { KITS } from './data/kits';
import { FACT_HEROES, FACT_RISKS, NO_RIFT_FACTS, asRiftFacts } from './facts';
import { EMPTY_RIFT_META, asRiftMeta, type RiftMeta } from './meta';
import { RISKS, RISK_MOST } from './risk';
import { newRun } from './run';
import type { RiftState, RiskLevel } from './types';

const PERKS = { hp: 0, rerolls: 0, sparks: 0, items: [] } as const;
const won = (species: number, risk: RiskLevel, daily = false): RiftState => ({
  ...newRun({
    species,
    risk,
    daily,
    perks: PERKS,
    assist: { tempo: 100, warnPct: 100, damagePct: 100 },
  }),
  phase: 'end',
  won: true,
  room: 14,
  path: Array<number>(15).fill(0),
});

describe('what the profile counts of Rift Hunter', () => {
  it('knows the same Pokémon and levels as the rules', () => {
    expect(FACT_HEROES).toEqual(KITS.map(({ species }) => species));
    expect(FACT_RISKS).toBe(RISK_MOST);
  });

  it('counts nothing before the first win', () => {
    expect(asRiftFacts(EMPTY_RIFT_META)).toEqual(NO_RIFT_FACTS);
    const lost = bankRun(EMPTY_RIFT_META, 'a', { ...won(25, 0), won: false });
    expect(asRiftFacts(lost)).toEqual(NO_RIFT_FACTS);
  });

  it('counts free and daily wins, each Pokémon once', () => {
    let meta: RiftMeta = bankRun(EMPTY_RIFT_META, 'rift-2026-12-27', won(94, 1, true));
    expect(asRiftFacts(meta)).toEqual({ wins: 1, heroes: 1, risk: 0 });
    meta = bankRun(meta, 'b', won(94, 0));
    meta = bankRun(meta, 'c', won(25, 0));
    expect(asRiftFacts(meta)).toEqual({ wins: 3, heroes: 2, risk: 0 });
  });

  it('knows from the open level at which one was won, up to the last', () => {
    for (const risk of RISKS) {
      const meta = bankRun({ ...EMPTY_RIFT_META, risk }, 'a', won(25, risk));
      // At the top nothing opens any more, so there it cannot tell the last two apart.
      expect(asRiftFacts(meta)!.risk).toBe(Math.min(risk, RISK_MOST - 1));
    }
    const daily = bankRun({ ...EMPTY_RIFT_META, wins: 1, risk: 3 }, 'a', won(25, 1, true));
    expect(asRiftFacts(daily)!.risk).toBe(2);
  });

  it('counts what was won before there were levels', () => {
    // As v3.11.2 wrote it.
    const old = { v: 1, settled: ['a'], shards: 12, runs: 9, wins: 7, won: [25, 94, 35, 1, 4, 7] };
    expect(asRiftFacts(old)).toEqual({ wins: 7, heroes: 6, risk: 0 });
    expect(asRiftMeta(old)).toMatchObject({ wins: 7, won: [25, 1, 4, 7, 94, 35], risk: 1 });
  });

  it('takes nothing from a damaged save', () => {
    for (const raw of [null, 7, [], { won: [25] }, { v: 2, wins: 3 }]) {
      expect(asRiftFacts(raw)).toBeUndefined();
    }
    const odd = { v: 1, wins: -3, won: [25, 25, 9999, '94', null], risk: 9 };
    expect(asRiftFacts(odd)).toEqual({ wins: 1, heroes: 1, risk: 0 });
    expect(asRiftFacts({ v: 1, wins: 'x', won: 'x', risk: 5 })).toEqual(NO_RIFT_FACTS);
  });
});
