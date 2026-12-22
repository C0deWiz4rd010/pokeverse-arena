import { describe, expect, it } from 'vitest';
import { StepTween, fieldHeight } from './motion';

describe('StepTween', () => {
  it('glides from tile to tile', () => {
    const step = new StepTween(false);
    step.start(1, 1, 2, 1, 140, 1000);
    step.update(1070);
    expect([step.x, step.active]).toEqual([1.5, true]);
    step.update(1140);
    expect([step.x, step.active]).toEqual([2, false]);
  });

  it('with reduced motion jumps at once but still pauses for the whole step', () => {
    const step = new StepTween(true);
    step.start(1, 1, 2, 1, 140, 1000);
    expect(step.x).toBe(2);
    step.update(1100);
    expect([step.x, step.active]).toEqual([2, true]);
    step.update(1140);
    expect(step.active).toBe(false);
  });
});

describe('fieldHeight', () => {
  it('fits a landscape phone and keeps the usual size elsewhere', () => {
    expect(fieldHeight(700, 360)).toBe(288);
    expect(fieldHeight(340, 740)).toBe(360);
    expect(fieldHeight(900, 800)).toBe(558);
  });
});
