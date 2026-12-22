/** Type-only aliases for the lazily imported PixiJS module (the split scene classes share them). */
export type Pixi = typeof import('pixi.js');
export type PApplication = import('pixi.js').Application;
export type PContainer = import('pixi.js').Container;
export type PTexture = import('pixi.js').Texture;
export type PSprite = import('pixi.js').Sprite;
export type PGraphics = import('pixi.js').Graphics;

export const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Remove and destroy a layer's nodes (the shared textures stay). */
export function clearLayer(layer: PContainer): void {
  // a Graphics keeps its context and GPU buffers unless told to drop them
  for (const child of layer.removeChildren()) child.destroy({ children: true, context: true });
}
