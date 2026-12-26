/** A media query as a signal, for the few places where the order of the page itself changes. */
import { DestroyRef, inject, signal, type Signal } from '@angular/core';

/** Phones held sideways, as the mixin `short` of the styles. */
export const SHORT = '(max-height: 480px) and (orientation: landscape)';

/** Needs an injection context. Where nothing can be asked (specs), it is false. */
export function injectMedia(query: string): Signal<boolean> {
  const list = typeof matchMedia === 'undefined' ? null : matchMedia(query);
  const matches = signal(list?.matches ?? false);
  const update = () => matches.set(list!.matches);
  list?.addEventListener?.('change', update);
  inject(DestroyRef).onDestroy(() => list?.removeEventListener?.('change', update));
  return matches.asReadonly();
}
