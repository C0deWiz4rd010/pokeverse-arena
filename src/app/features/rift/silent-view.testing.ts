import { EVENT_SIZE, type World } from '../../game/rift/world';
import type { Look, RiftView, RiftViewOptions } from './render/rift-view';

/** A picture that shows nothing and tells what it was asked for. */
export class SilentView implements RiftView {
  readonly calls: string[] = [];
  /** Codes of all events it was told. */
  readonly events: number[] = [];
  world: World | null = null;
  fail = false;
  failLoad = false;
  /** Mounting waits for this. */
  door: Promise<void> = Promise.resolve();
  constructor(readonly options: RiftViewOptions) {}
  async mount(): Promise<void> {
    this.calls.push('mount');
    await this.door;
    if (this.fail) throw new Error('no');
  }
  load(zone: number, species: readonly number[]): Promise<void> {
    this.calls.push(`load ${zone} ${species.length}`);
    return this.failLoad ? Promise.reject(new Error('no')) : Promise.resolve();
  }
  setRoom(): void {
    this.calls.push('room');
  }
  ticked(w: World): void {
    for (let n = 0; n < w.evN; n++) this.events.push(w.ev[n * EVENT_SIZE]!);
  }
  draw(w: World): void {
    this.world = w;
  }
  resize(): void {
    this.calls.push('resize');
  }
  /** How it shall look now. */
  look: Look | null = null;
  setLook(look: Look): void {
    this.look = look;
  }
  destroy(): void {
    this.calls.push('destroy');
  }
}
