import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  ViewEncapsulation,
  afterNextRender,
  inject,
  input,
} from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ModalDirective } from '../../../core/ui/modal/modal';
import { RpgService } from '../rpg.service';

/** The dialog over the field that camp, garden and notice board share. */
@Component({
  selector: 'pv-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // also styles what the three screens project into it; every rule sits under .pnl
  encapsulation: ViewEncapsulation.None,
  imports: [TranslatePipe, ModalDirective],
  template: `
    <div class="pnl" role="dialog" pvModal tabindex="-1" aria-labelledby="pnl-title" (pvModalClose)="close()" (keydown)="onKey($event)" (click)="keepFocus()">
      <header class="pnl-head">
        <h2 id="pnl-title"><span aria-hidden="true">{{ icon() }}</span> {{ heading() | t }}</h2>
        <button type="button" class="pnl-btn" data-pad-back data-autofocus (click)="close()">{{ closeLabel() | t }}</button>
      </header>
      <ng-content />
      <p class="pnl-status" role="status">{{ status() }}</p>
    </div>
  `,
  styleUrl: './panel.scss',
})
export class PanelComponent {
  private readonly svc = inject(RpgService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  readonly icon = input.required<string>();
  /** English text; the dictionary has the rest. */
  readonly heading = input.required<string>();
  readonly closeLabel = input('Close');
  /** What the last action did, already translated. */
  readonly status = input('');

  protected close(): void {
    this.svc.closeMenu();
  }

  /** X closes, like Escape. */
  protected onKey(e: KeyboardEvent): void {
    if ((e.key !== 'x' && e.key !== 'X') || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    this.close();
  }

  /** An action can remove or disable the very button pressed: keep the keyboard inside. */
  protected keepFocus(): void {
    afterNextRender(
      () => {
        const at = document.activeElement;
        if (at && this.host.contains(at) && !at.matches(':disabled')) return;
        this.host.querySelector<HTMLElement>('[data-pad-back]')?.focus();
      },
      { injector: this.injector },
    );
  }
}
