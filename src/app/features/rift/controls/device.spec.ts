import type { PadState } from '../../../core/input/gamepad';
import { DeviceWatch } from './device';
import type { InputMode } from './rift-input';

const STILL: PadState = {
  ...{ up: false, down: false, left: false, right: false, run: false },
  ...{ aPressed: false, bPressed: false, nav: null },
};

describe('DeviceWatch', () => {
  let heard: InputMode[];
  let watches: boolean;
  let device: DeviceWatch;

  beforeEach(() => {
    heard = [];
    watches = true;
    device = new DeviceWatch(
      () => watches,
      (mode) => heard.push(mode),
    );
  });
  afterEach(() => device.destroy());

  const key = (name: string) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const point = (pointerType: string) =>
    document.body.dispatchEvent(new PointerEvent('pointerdown', { pointerType, bubbles: true }));

  it('knows what you choose with', () => {
    device.pad({ ...STILL, nav: 'down' });
    key('Enter');
    point('touch');
    device.pad({ ...STILL, aPressed: true });
    key('ArrowUp');
    point('pen');
    expect(heard).toEqual(['pad', 'keys', 'touch', 'pad', 'keys', 'touch']);
  });

  it('takes nothing for a choice that is none', () => {
    // A stick that trembles, a volume key, and the mouse, which goes with keys and with a gamepad.
    device.pad({ ...STILL, ax: 0.1, ay: 0.2 });
    device.pad(null);
    key('AudioVolumeUp');
    key('Control');
    point('mouse');
    expect(heard).toEqual([]);
  });

  it('is silent in a room and when the page is gone', () => {
    watches = false;
    key('Enter');
    device.pad({ ...STILL, aPressed: true });
    watches = true;
    device.destroy();
    key('Enter');
    point('touch');
    expect(heard).toEqual([]);
  });
});
