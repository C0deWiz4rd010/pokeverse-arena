/** What the page needs from the picture. No type of the drawing library leaves this folder. */
import { InjectionToken } from '@angular/core';
import type { PokemonType } from '../../../core/utils/type-chart';
import type { RoomSpec } from '../../../game/rift/types';
import type { World } from '../../../game/rift/world';
import type { Look } from './frame';
import { PixiRiftView } from './pixi-rift-view';

export type { Look } from './frame';

export interface RiftView {
  /** Fails when there is no WebGL or its code cannot be loaded. */
  mount(host: HTMLElement): Promise<void>;
  /** The art of a zone and of everybody in it; never fails for a missing Pokémon picture. */
  load(zone: RoomSpec['zone'], species: readonly number[]): Promise<void>;
  setRoom(room: RoomSpec): void;
  /** After every single tick, for what only its events tell. */
  ticked(w: World): void;
  /** `alpha`: how far the time has come from the tick before the last (0) to the last one (1). */
  draw(w: World, alpha: number): void;
  /** At once, also while everything stands still. */
  setLook(look: Look): void;
  resize(): void;
  destroy(): void;
}

export interface RiftViewOptions {
  /** Only for the stand-in of a Pokémon whose picture is missing. */
  typeOf(species: number): PokemonType;
  /** A modest device: fewer pixels. */
  readonly lean: boolean;
  /** How it looks in the beginning. */
  readonly look: Look;
  /** The GPU was taken away (true) or came back (false); nothing can be drawn in between. */
  lost(lost: boolean): void;
}

export interface RiftViews {
  /** Whether this browser can draw the game at all. */
  supported(): boolean;
  create(options: RiftViewOptions): RiftView;
}

/** The picture of Rift Hunter; specs put a silent one in its place. */
export const RIFT_VIEWS = new InjectionToken<RiftViews>('rift views', {
  providedIn: 'root',
  factory: () => ({ supported: hasWebGl, create: (options) => new PixiRiftView(options) }),
});

function hasWebGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    // Browsers limit the live contexts, so the one of this question goes straight back.
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return !!gl;
  } catch {
    return false;
  }
}
