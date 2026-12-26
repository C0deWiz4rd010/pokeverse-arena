import { Injectable, computed, signal } from '@angular/core';

/** One open overlay (dialog, sheet, palette …) on the {@link OverlayService} stack. */
export interface OverlayRef {
  /** The panel that stays interactive while this overlay is on top. */
  readonly panel: HTMLElement;
  /** True while no other overlay has been opened above this one. */
  isTop(): boolean;
  /** Closes this layer: drops it from the stack and hands `inert` back to the layer below. */
  release(): void;
}

interface Layer {
  readonly panel: HTMLElement;
  /** Undo for the inert attributes this layer set; null while another layer is on top. */
  undoInert: (() => void) | null;
}

/** Attribute that keeps an element (and everything in it) live under any overlay. */
export const KEEP_LIVE_ATTR = 'data-keep-live';

/**
 * Make everything outside `panel` inert — unreachable by keyboard, pointer and screen
 * readers — by marking every sibling along the path up to `<body>`. Elements marked
 * `data-keep-live` (scrims, the toast region, the confirm host) and `<script>` are
 * skipped, and an element that was already inert for another reason is left alone.
 * Returns the undo function.
 */
function inertOutside(panel: HTMLElement): () => void {
  const held: Element[] = [];
  for (let node: HTMLElement = panel; node.parentElement; node = node.parentElement) {
    for (const sibling of Array.from(node.parentElement.children)) {
      if (
        sibling === node ||
        sibling.tagName === 'SCRIPT' ||
        sibling.hasAttribute(KEEP_LIVE_ATTR) ||
        sibling.hasAttribute('inert')
      ) {
        continue;
      }
      sibling.setAttribute('inert', '');
      held.push(sibling);
    }
    if (node.parentElement === document.body) break;
  }
  return () => {
    for (const el of held) el.removeAttribute('inert');
  };
}

/**
 * The single owner of overlay stacking. Every `pvModal` registers here when it opens.
 * Only the TOP layer makes the rest of the page inert: opening a second overlay (the
 * command palette over a quick view, a confirm over a sheet) first gives the lower
 * layer's inert holds back, then inerts everything around the new top, so the two can
 * never lock each other out. Closing the top restores the layer below. Body scrolling
 * stays locked while any layer is open (the root reserves the scrollbar gutter, so the
 * page does not shift).
 */
@Injectable({ providedIn: 'root' })
export class OverlayService {
  private readonly stack: Layer[] = [];
  private readonly size = signal(0);
  private savedOverflow = '';

  /** Number of open overlays. */
  readonly depth = this.size.asReadonly();
  /** True while any overlay is open. */
  readonly anyOpen = computed(() => this.size() > 0);
  /**
   * Set by a page while the player holds a gamepad. A dialog then shows where it puts the focus: the
   * browser draws no ring by itself, because no key was pressed.
   */
  readonly byPad = signal(false);

  /** Push `panel` as the new top layer. */
  open(panel: HTMLElement): OverlayRef {
    const below = this.stack.at(-1);
    if (below) {
      below.undoInert?.();
      below.undoInert = null;
    }
    const layer: Layer = { panel, undoInert: null };
    this.stack.push(layer);
    layer.undoInert = inertOutside(panel);
    if (this.stack.length === 1) this.lockScroll();
    this.size.set(this.stack.length);
    return {
      panel,
      isTop: () => this.stack.at(-1) === layer,
      release: () => this.release(layer),
    };
  }

  /** True when `el` sits inside the current top layer (or no overlay is open). */
  isInTop(el: Element): boolean {
    const top = this.stack.at(-1);
    return !top || top.panel.contains(el);
  }

  private release(layer: Layer): void {
    const idx = this.stack.indexOf(layer);
    if (idx < 0) return;
    const wasTop = idx === this.stack.length - 1;
    layer.undoInert?.();
    layer.undoInert = null;
    this.stack.splice(idx, 1);
    const top = this.stack.at(-1);
    if (wasTop && top && top.panel.isConnected) top.undoInert = inertOutside(top.panel);
    if (this.stack.length === 0) this.unlockScroll();
    this.size.set(this.stack.length);
  }

  private lockScroll(): void {
    this.savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  private unlockScroll(): void {
    document.body.style.overflow = this.savedOverflow;
  }
}
