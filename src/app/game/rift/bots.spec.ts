/**
 * The players of `src/testing/rift-bot.ts`: what they react to and when. Every win rate of this
 * mode is measured with them, so a change here changes what all those numbers mean.
 */
import { FREE_KITS, LATE, createBot, playRooms } from '../../../testing/rift-bot';
import { emptyRoom, fixtureHero } from '../../../testing/rift-replay';
import { BITE_RADIUS } from './ai';
import { HERO_RADIUS } from './collide';
import { TILE } from './fixed';
import { ARCHETYPES } from './foes';
import { walkSpeed } from './hero';
import { decodeInput } from './input';
import { H, KIND, addFoe, createWorld, stepWorld } from './world';
import { isWindingUp } from './warnings';

/** Ticks since the first picture of a runner's warning when the bot first walks, or -1. It stands where it is hit. */
function reactionOf(...bot: Parameters<typeof createBot>): number {
  const room = { ...emptyRoom(21, 21), waves: [{ foes: [] }] };
  const w = createWorld(room, fixtureHero(), 'bots');
  // Far enough that the bot has no other reason to walk.
  const i = addFoe(w, KIND.runner, 9999, w.h[H.x]! + 3 * TILE, w.h[H.y]!, 9000);
  const play = createBot(...bot);
  let warned = 0;
  while (warned === 0 || isWindingUp(w, i)) {
    const input = play(w);
    if (decodeInput(input).moving) return warned - 1;
    // Nobody pushes the runner or puts it to sleep.
    stepWorld(w, input & 0x3ff);
    if (isWindingUp(w, i)) warned++;
  }
  return -1;
}

describe('the simple bot', () => {
  it('leaves a warning at the last moment that is enough for the slowest Pokémon', () => {
    expect(LATE).toBe(Math.ceil((BITE_RADIUS + HERO_RADIUS) / walkSpeed(70)));
  });

  it('does nothing about it before', () => {
    const left = ARCHETYPES.runner.warning - reactionOf('simple');
    expect(left).toBeLessThanOrEqual(LATE);
    // It looks up every six ticks.
    expect(left).toBeGreaterThan(LATE - 6);
  });

  it('can be told to ignore warnings', () => {
    expect(reactionOf('simple', 0)).toBe(-1);
  });

  /**
   * Zone 1 is there to teach what a warning means. A starter whose healing outweighs every hit would
   * win there without looking, and no number of the foes could change that for it alone.
   */
  it.each(FREE_KITS)('never survives zone 1 with warnings ignored (kit %i)', (species) => {
    const rooms = [0, 1, 2, 3, 4];
    for (let n = 0; n < 10; n++) {
      const last = playRooms({ species, bot: 'simple', rooms, late: 0 }, `ignored ${n}`).at(-1)!;
      expect(last.outcome, `seed ${n}`).toBe('down');
    }
  });
});

describe('the good bot', () => {
  it('reacts twelve ticks after it could see the warning', () => {
    const seen = reactionOf('good');
    expect(seen).toBeGreaterThanOrEqual(12);
    expect(seen).toBeLessThan(12 + 6);
  });
});
