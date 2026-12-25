import { FrameStats } from './frame-stats';

describe('FrameStats', () => {
  it('knows the cost of a tick and of a picture', () => {
    const stats = new FrameStats();
    stats.frame(2, 1, 4);
    stats.frame(0, 0, 2);
    expect(stats.report()).toEqual({ frames: 2, ticks: 2, simMsPerTick: 0.5, drawMsPerFrame: 3 });
  });

  it('starts anew after a reset and does not divide by nothing', () => {
    const stats = new FrameStats();
    stats.frame(1, 5, 5);
    stats.reset();
    expect(stats.report()).toEqual({ frames: 0, ticks: 0, simMsPerTick: 0, drawMsPerFrame: 0 });
  });

  it('forgets the oldest frames when it is full', () => {
    const stats = new FrameStats();
    stats.frame(1, 1000, 1000);
    for (let n = 0; n < 60 * 144; n++) stats.frame(1, 1, 2);
    expect(stats.report()).toEqual({
      frames: 60 * 144,
      ticks: 60 * 144,
      simMsPerTick: 1,
      drawMsPerFrame: 2,
    });
  });
});
