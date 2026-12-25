import { EV } from '../../../game/rift/events';
import { EVENT_SIZE, type World } from '../../../game/rift/world';
import { WORD_TICKS, WordFeed } from './words';

function tick(...codes: number[]): World {
  const ev = new Int32Array(EVENT_SIZE * 8);
  codes.forEach((code, n) => (ev[n * EVENT_SIZE] = code));
  return { ev, evN: codes.length } as unknown as World;
}

describe('WordFeed', () => {
  it('shows a word for a second', () => {
    const feed = new WordFeed();
    feed.ticked(tick(EV.defeat));
    expect(feed.word()).toBeNull();
    feed.ticked(tick(EV.defeat, EV.perfect));
    for (let n = 1; n < WORD_TICKS; n++) feed.ticked(tick());
    expect(feed.word()?.text).toBe('Perfect!');
    feed.ticked(tick());
    expect(feed.word()).toBeNull();
  });

  it('shows one at a time, and what saved you is not covered by a dodge', () => {
    const feed = new WordFeed();
    feed.ticked(tick(EV.sash, EV.perfect));
    expect(feed.word()?.text).toBe('Focus Sash!');
    feed.ticked(tick(EV.revive));
    expect(feed.word()?.text).toBe('Back on your feet!');
    feed.clear();
    feed.ticked(tick(EV.perfect));
    expect(feed.word()?.text).toBe('Perfect!');
  });
});
