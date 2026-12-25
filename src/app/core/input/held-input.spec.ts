import { GamepadPoller, type PadState } from './gamepad';
import { InputHub } from './input-hub';

/** What a game with held buttons needs on top of single presses. */
describe('held input', () => {
  const key = (type: string, name: string, init: KeyboardEventInit = {}) =>
    window.dispatchEvent(new KeyboardEvent(type, { key: name, cancelable: true, ...init }));

  it('tells every layer about every released key', () => {
    const hub = new InputHub();
    const log: string[] = [];
    const stops = (['overworld', 'menu'] as const).map((level) =>
      hub.push({ level, press: () => true, releaseKey: (name) => log.push(`${level} ${name}`) }),
    );
    key('keyup', 'j');
    stops.forEach((stop) => stop());
    key('keyup', 'k');
    expect(log).toEqual(['overworld j', 'menu j']);
  });

  it('gives a released key the name it had when it went down', () => {
    const hub = new InputHub();
    const log: string[] = [];
    const stop = hub.push({ level: 'menu', press: () => true, releaseKey: (k) => log.push(k) });
    key('keydown', '1', { code: 'Digit1' });
    key('keydown', '!', { code: 'Digit1', repeat: true, shiftKey: true });
    key('keyup', '!', { code: 'Digit1', shiftKey: true });
    key('keyup', '!', { code: 'Digit1', shiftKey: true });
    expect(log).toEqual(['1', '!']);
    stop();
  });

  it('reports the stick as it is and every button that is down', () => {
    const frames: (PadState | null)[] = [];
    const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: i === 5 || i === 9 }));
    const pad = { connected: true, axes: [0.3, -0.1], buttons } as unknown as Gamepad;
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
    const poller = new GamepadPoller((state) => frames.push(state && { ...state }));
    poller.poll(0);
    poller.poll(16);
    expect(frames[1]).toMatchObject({ ax: 0.3, ay: -0.1, held: (1 << 5) | (1 << 9), up: false });
    Reflect.deleteProperty(navigator, 'getGamepads');
  });
});
