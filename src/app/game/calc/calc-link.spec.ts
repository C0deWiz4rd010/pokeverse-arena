import { describe, expect, it } from 'vitest';
import { parseCalcQuery } from './calc-link';

const parse = (query: Record<string, string>) => parseCalcQuery((k) => query[k] ?? null);

describe('parseCalcQuery', () => {
  it('reads a full query', () => {
    expect(parse({ a: '6', d: '10034', m: 'fire-blast', slot: '0' })).toEqual({
      a: 6,
      d: 10034,
      m: 'fire-blast',
      slot: 0,
    });
  });

  it('leaves out everything outside the whitelist', () => {
    for (const value of ['0', '1026', '10000', '10401', '-1', '1e3', '0x10', ' 6', '6.5', '']) {
      expect(parse({ a: value, d: value })).toEqual({});
    }
    for (const m of ['../x', 'Fire', 'a b', '<img>', 'a'.repeat(41), '%2e', '']) {
      expect(parse({ m })).toEqual({});
    }
    for (const slot of ['6', '-1', 'first']) expect(parse({ slot })).toEqual({});
    expect(parse({ x: '1', __proto__: '6' })).toEqual({});
  });
});
