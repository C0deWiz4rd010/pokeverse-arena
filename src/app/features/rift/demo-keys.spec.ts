import { InputHub, type InputAction } from '../../core/input/input-hub';
import { decodeInput } from '../../game/rift/input';
import { DemoKeys } from './demo-keys';

describe('DemoKeys', () => {
  const press = (keys: DemoKeys, action: InputAction | null, repeat = false) =>
    keys.press({ action, key: '', repeat, source: 'key' });

  it('walks where the held keys point, also between two directions', () => {
    const keys = new DemoKeys();
    expect(decodeInput(keys.read()).moving).toBe(false);
    press(keys, 'right');
    expect(decodeInput(keys.read())).toMatchObject({ moving: true, angle: 0 });
    press(keys, 'down');
    expect(decodeInput(keys.read())).toMatchObject({ moving: true, angle: 32 });
    keys.release('right');
    expect(decodeInput(keys.read())).toMatchObject({ moving: true, angle: 64 });
    press(keys, 'up');
    expect(decodeInput(keys.read()).moving).toBe(false);
  });

  it('does not lose a tap that ends before the next tick', () => {
    const keys = new DemoKeys();
    press(keys, 'confirm');
    keys.release('confirm');
    expect(decodeInput(keys.read()).dodge).toBe(true);
    expect(decodeInput(keys.read()).dodge).toBe(false);
  });

  it('leaves keys alone that it has no use for', () => {
    const keys = new DemoKeys();
    expect(press(keys, null)).toBe(false);
    expect(press(keys, 'cancel')).toBe(false);
    expect(press(keys, 'confirm')).toBe(true);
  });

  it('works with the real keyboard and lets go when the window does', () => {
    const hub = new InputHub();
    const keys = new DemoKeys();
    const stop = hub.push(keys);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(decodeInput(keys.read())).toMatchObject({ moving: true, angle: 128, dodge: true });
    window.dispatchEvent(new Event('blur'));
    expect(keys.read()).toBe(0);
    stop();
  });
});
