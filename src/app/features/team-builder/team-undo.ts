import { Injectable, inject } from '@angular/core';
import { ToastService } from '../../core/ui/toast/toast.service';
import { TeamBuilderService } from './team-builder.service';

const TOAST_MS = 8000;

/** The "Undo" button after a change that removed members, wherever the change was made. */
@Injectable({ providedIn: 'root' })
export class TeamUndo {
  private readonly store = inject(TeamBuilderService);
  private readonly toast = inject(ToastService);

  /** `title` says what happened (English key or finished sentence). */
  offer(title: string): void {
    this.toast.show(
      {
        title,
        icon: 'rotate-ccw',
        kind: 'info',
        action: { label: 'Undo', run: () => this.run() },
      },
      TOAST_MS,
    );
  }

  run(): void {
    if (this.store.undo() || !this.store.canUndo()) return;
    this.toast.show(
      {
        title: 'Your team is full',
        text: 'Remove a member first, then undo again.',
        icon: 'triangle-alert',
        kind: 'info',
      },
      TOAST_MS,
    );
  }
}
