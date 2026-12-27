/**
 * Opens the picture and keeps it: mounted once, loaded again only when somebody else comes on, and
 * given up when the device takes it away for too long.
 */
import type { PokemonType } from '../../core/utils/type-chart';
import { speciesBase } from '../../game/rift/data/rift-data';
import type { RoomSpec } from '../../game/rift/types';
import { Patience } from './patience';
import type { Look, RiftView, RiftViews } from './render/rift-view';

/** Browsers give a lost picture back within a moment, or not at all. */
const PICTURE_BACK_MS = 5000;

export interface StageHost {
  /** Where the picture goes. */
  field(): HTMLElement;
  /** The GPU took it away (true) or gave it back (false). */
  lost(lost: boolean): void;
  /** It did not come back in time. */
  gone(): void;
}

/** The main type of a species, for the stand-in of a missing picture. */
export function typeOf(species: number): PokemonType {
  return speciesBase(species)?.types[0] ?? 'normal';
}

/** One zone with everybody in it, loaded or on its way. */
interface Cast {
  readonly name: string;
  readonly ready: Promise<void>;
}

export class Stage {
  private view: RiftView | null = null;
  private mounted: Promise<void> = Promise.resolve();
  /** It could not be opened, so nothing will ever load into it. */
  private isBroken = false;
  private cast: Cast | null = null;
  private readonly patience = new Patience(PICTURE_BACK_MS, () => this.host.gone());

  constructor(
    private readonly views: RiftViews,
    private readonly lean: boolean,
    private look: Look,
    private readonly host: StageHost,
  ) {}

  /** The picture that is open now. */
  get now(): RiftView | null {
    return this.view;
  }

  /** Whether this browser can show it at all. */
  supported(): boolean {
    return this.views.supported();
  }

  /**
   * The picture with this zone in it; null when it was closed in the meantime. Fails when it cannot be
   * opened or loaded, and may then be asked again.
   */
  async open(zone: RoomSpec['zone'], species: readonly number[]): Promise<RiftView | null> {
    // Asked for ahead of time without a network, maybe, and now there is one.
    if (this.isBroken) this.close();
    const view = (this.view ??= this.mount());
    try {
      await this.load(view, zone, species);
    } catch (error) {
      if (this.view === view) throw error;
    }
    return this.view === view ? view : null;
  }

  /** The same ahead of time. Whether it worked is only of interest once it is needed. */
  prepare(zone: RoomSpec['zone'], species: readonly number[]): void {
    this.open(zone, species).catch(() => undefined);
  }

  /**
   * For the picture that is open and for every one that comes after it. It draws at once, in the
   * middle of an update of the page: if that fails, it is reported, but the page is updated anyway.
   */
  setLook(look: Look): void {
    this.look = look;
    try {
      this.view?.setLook(look);
    } catch (error) {
      reportError(error);
    }
  }

  close(): void {
    this.view?.destroy();
    this.view = this.cast = null;
    this.isBroken = false;
    // A picture that is gone cannot get its context back.
    this.patience.wait(false);
  }

  /** For good. */
  destroy(): void {
    this.close();
    this.patience.destroy();
  }

  private mount(): RiftView {
    const view = this.views.create({
      typeOf,
      lean: this.lean,
      look: this.look,
      lost: (lost) => {
        this.patience.wait(lost);
        this.host.lost(lost);
      },
    });
    this.mounted = view.mount(this.host.field());
    this.mounted.catch(() => {
      if (this.view === view) this.isBroken = true;
    });
    return view;
  }

  /** Two that ask for the same get the same; one that failed is forgotten. */
  private load(view: RiftView, zone: RoomSpec['zone'], species: readonly number[]): Promise<void> {
    const name = `${zone}: ${species.join()}`;
    if (this.cast?.name === name) return this.cast.ready;
    const before = this.cast?.ready ?? this.mounted;
    const cast: Cast = {
      name,
      // One after the other, or the slower one would win.
      ready: before.catch(() => this.mounted).then(() => view.load(zone, species)),
    };
    this.cast = cast;
    cast.ready.catch(() => {
      if (this.cast === cast) this.cast = null;
    });
    return cast.ready;
  }
}
