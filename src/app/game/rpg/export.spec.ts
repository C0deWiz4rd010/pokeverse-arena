import { sameSet, toExport } from './export';
import { makePartyMon } from './party';

describe('Team Builder export', () => {
  const mon = { ...makePartyMon('pikachu', 25, 12, 30), nickname: 'Zap', ability: 'static', nature: 'Jolly', moves: ['thunder-shock', 'growl'] };

  it('copies what the roster stores, sharing no arrays', () => {
    const copy = toExport(mon);
    expect(copy).toEqual({ id: 25, nickname: 'Zap', ability: 'static', moves: ['thunder-shock', 'growl'], level: 12, natureName: 'Jolly' });
    expect(copy.moves).not.toBe(mon.moves);
  });

  it('tells a copy from a different Pokémon', () => {
    const copy = toExport(mon);
    expect(sameSet(copy, { ...copy })).toBe(true);
    // the Team Builder drops moves its species cannot learn
    expect(sameSet({ ...copy, moves: ['harden', 'gust'] }, { ...copy, moves: ['gust'] }, ['gust'])).toBe(true);
    for (const change of [{ level: 13 }, { natureName: 'Bold' }, { nickname: '' }, { moves: ['growl'] }, { id: 26 }, { ability: 'x' }]) {
      expect(sameSet(copy, { ...copy, ...change })).toBe(false);
    }
  });

  it('lets a field the Adventure never filled match the default the roster chose', () => {
    const bare = toExport(makePartyMon('pikachu', 25, 12, 30));
    expect(sameSet(bare, { ...bare, ability: 'static', natureName: 'Hardy', moves: ['growl'] })).toBe(true);
  });
});
