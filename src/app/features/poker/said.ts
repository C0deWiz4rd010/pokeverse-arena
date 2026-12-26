/** What a press in the shop brought, or why it did nothing, right where it was pressed. */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  input,
  viewChild,
} from '@angular/core';
import { IconComponent } from '../../core/ui/icon/icon';

/** What the last press brought, or why it did nothing. */
export interface Message {
  readonly text: string;
  readonly refused: boolean;
  /** The item of the shop it is about, as `placeOf` names it. */
  readonly at?: string;
}

/** Inputs: `message`; `at` = the place of this line, shown for messages whose place begins so. */
@Component({
  selector: 'pv-poker-said',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  // The live region of the page reads it out.
  template: `
    @if (own(); as said) {
      <p #line [class.refused]="said.refused">
        <pv-icon [name]="said.refused ? 'info' : 'check'" />&ngsp;<span>{{ said.text }}</span>
      </p>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    p {
      grid-column: 1 / -1;
      margin: 0;
      /* The shop says how much of the screen its bar covers. */
      scroll-margin-block: var(--clear-top, 0) var(--clear, 0);
      padding: 0.35rem 0.6rem;
      border-left: 3px solid var(--success);
      border-radius: 4px;
      background: color-mix(in srgb, var(--success) 12%, var(--surface-solid));
      font-size: var(--fs-sm);
      font-weight: 600;
      line-height: 1.3;
    }
    .refused {
      border-color: var(--accent-3);
      background: color-mix(in srgb, var(--accent-3) 12%, var(--surface-solid));
    }
    pv-icon {
      vertical-align: -0.12em;
    }
  `,
})
export class PokerSaidComponent {
  readonly message = input.required<Message | null>();
  readonly at = input.required<string>();

  protected readonly own = computed(() => {
    const said = this.message();
    return said?.at?.startsWith(this.at()) ? said : null;
  });
  private readonly line = viewChild<ElementRef<HTMLElement>>('line');

  constructor() {
    // A press must never seem to do nothing: every message comes into sight, also the same one again.
    afterRenderEffect(() => {
      if (!this.own()) return;
      // Not in jsdom.
      this.line()?.nativeElement.scrollIntoView?.({ block: 'nearest' });
    });
  }
}
