import type { ShareOutcome } from '../../core/ui/share';
import type { ToastService } from '../../core/ui/toast/toast.service';

/** Say what happened to a shared page; a shared or cancelled sheet needs no toast. */
export function toastShare(toasts: ToastService, outcome: ShareOutcome): void {
  if (outcome === 'copied') {
    toasts.show({ title: 'Result copied to clipboard', icon: 'copy', kind: 'info' });
  } else if (outcome === 'failed') {
    toasts.show({ title: 'Could not copy the result', icon: 'triangle-alert', kind: 'error' });
  }
}
