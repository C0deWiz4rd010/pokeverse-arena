/**
 * Which device you choose with on the pages around the rooms. `RiftInput` hears nothing there, but the
 * first words of a room or of the tutorial have to fit what is in your hands already.
 */
import type { PadState } from '../../../core/input/gamepad';
import type { InputMode } from './rift-input';

/** What moves the focus or presses a button. Others, like the volume keys of a phone, say nothing. */
const CHOOSES = /^(Enter| |Tab|Arrow.+)$/;

export class DeviceWatch {
  /** `use` is only called while `watches` says so: in a room every input counts there. */
  constructor(
    private readonly watches: () => boolean,
    private readonly use: (mode: InputMode) => void,
  ) {
    // On the way down, before the press has opened the next page.
    document.addEventListener('keydown', this.onKey, true);
    document.addEventListener('pointerdown', this.onPointer, true);
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKey, true);
    document.removeEventListener('pointerdown', this.onPointer, true);
  }

  /** One frame of the gamepad, before the page gets it. A stick that only trembles is no choice. */
  pad(state: PadState | null): void {
    if (state?.nav || state?.aPressed) this.note('pad');
  }

  private readonly onKey = ({ key }: KeyboardEvent): void => {
    if (CHOOSES.test(key)) this.note('keys');
  };

  /** A mouse goes with keys as well as with a gamepad, so it changes nothing, as in the room. */
  private readonly onPointer = ({ pointerType }: PointerEvent): void => {
    if (pointerType !== 'mouse') this.note('touch');
  };

  private note(mode: InputMode): void {
    if (this.watches()) this.use(mode);
  }
}
