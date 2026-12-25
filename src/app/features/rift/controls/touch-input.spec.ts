import { STICK_DEAD, STICK_RING, TouchInput } from './touch-input';

const ZONE = { left: 0, top: 300, right: 170, bottom: 640 };
const REACH = STICK_RING / 2;

describe('TouchInput', () => {
  function setup() {
    const pressed: number[] = [];
    return { touch: new TouchInput((button) => pressed.push(button)), pressed };
  }

  it('puts the ring where the thumb lands and follows it', () => {
    const { touch } = setup();
    expect(touch.stick()).toBeNull();
    touch.grab(1, 60, 500, ZONE);
    expect(touch.stick()).toEqual({ x: 60, y: 500, dx: 0, dy: 0 });
    touch.move(1, 60 + STICK_DEAD, 480);
    expect(touch.stick()).toEqual({ x: 60, y: 500, dx: STICK_DEAD, dy: -20 });
    touch.release(1);
    expect(touch.stick()).toBeNull();
  });

  it('pulls the ring along, so that the way back is short', () => {
    const { touch } = setup();
    touch.grab(1, 80, 450, ZONE);
    touch.move(1, 80, 450 + REACH + 30);
    expect(touch.stick()).toMatchObject({ x: 80, y: 480, dy: REACH });
    touch.move(1, 80, 470);
    expect(touch.stick()!.dy).toBe(-10);
  });

  it('never pulls the ring under the buttons or off the screen', () => {
    const { touch } = setup();
    touch.grab(1, 80, 500, ZONE);
    touch.move(1, 400, 500);
    expect(touch.stick()).toMatchObject({ x: ZONE.right - REACH, dx: 400 - 114 });
    touch.move(1, -50, 500);
    expect(touch.stick()!.x).toBe(REACH);
    // Begun closer to the edge than the ring is wide: it stays there, but goes no further.
    touch.reset();
    touch.grab(2, 20, 500, ZONE);
    touch.move(2, -90, 500);
    expect(touch.stick()!.x).toBe(20);
  });

  it('keeps two thumbs apart, whatever they do', () => {
    const { touch, pressed } = setup();
    touch.grab(1, 60, 500, ZONE);
    touch.press(2, 3);
    touch.press(4, 0);
    touch.move(2, 10, 10);
    touch.move(1, 90, 500);
    expect(touch.stick()).toMatchObject({ x: 60, dx: 30 });
    expect(touch.buttons()).toBe((1 << 3) | 1);
    touch.release(2);
    expect(touch.buttons()).toBe(1);
    expect(touch.stick()).not.toBeNull();
    touch.release(1);
    expect(touch.buttons()).toBe(1);
    expect(pressed).toEqual([3, 0]);
  });

  it('gives one control to one finger only', () => {
    const { touch, pressed } = setup();
    touch.grab(1, 60, 500, ZONE);
    touch.grab(2, 100, 500, ZONE);
    touch.press(1, 2);
    expect(touch.stick()!.x).toBe(60);
    expect(pressed).toEqual([]);
    // Two fingers on one button: it is held until both are gone.
    touch.press(5, 1);
    touch.press(6, 1);
    touch.release(5);
    expect(touch.buttons()).toBe(1 << 1);
    touch.release(6);
    expect(touch.buttons()).toBe(0);
  });

  it('forgets every finger at once, also those that are still down', () => {
    const { touch } = setup();
    touch.grab(1, 60, 500, ZONE);
    touch.press(2, 1);
    touch.reset();
    expect(touch.stick()).toBeNull();
    expect(touch.buttons()).toBe(0);
    touch.move(1, 100, 500);
    touch.release(1);
    expect(touch.stick()).toBeNull();
  });
});
