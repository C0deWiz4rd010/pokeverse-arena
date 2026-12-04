import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { titleCase, typeColorVar } from '../format';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

const LIGHT_TEXT = new Set(['fighting', 'ghost', 'dragon', 'dark']);

/** Colored, labelled type pill. Conveys type by icon + text, not color alone. */
@Component({
  imports: [TranslatePipe],
  selector: 'pv-type-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="badge"
      [class.light]="lightText()"
      [attr.data-size]="size()"
      [style.--c]="color()"
      [style.background]="bg()"
    >
      <span class="dot" aria-hidden="true"></span>
      {{ label() | t }}
    </span>
  `,
  styles: [
    `
      .badge {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        padding: 0.22rem 0.7rem;
        border-radius: 999px;
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.02em;
        /* Dark ink on the light type colours, white on the dark ones — both ≥ 4.5:1 (WCAG AA). */
        color: var(--on-accent, #0b0a1f);
        border: 1px solid color-mix(in srgb, var(--c) 60%, transparent);
        white-space: nowrap;
      }
      /* Compact pill for dense rows (cards, compare grid, battle HUD). */
      .badge[data-size='sm'] {
        gap: 0.25rem;
        padding: 0.1rem 0.42rem;
        font-size: 0.62rem;
      }
      .badge[data-size='sm'] .dot {
        width: 6px;
        height: 6px;
      }
      .badge[data-size='lg'] {
        gap: 0.5rem;
        padding: 0.3rem 0.95rem;
        font-size: var(--fs-md, 1rem);
      }
      .badge[data-size='lg'] .dot {
        width: 10px;
        height: 10px;
      }
      .badge.light {
        color: #fff;
        text-shadow: 0 1px 2px rgba(0, 0, 0, 0.4);
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: currentColor;
        opacity: 0.9;
      }
    `,
  ],
})
export class TypeBadgeComponent {
  readonly type = input.required<string>();
  /** `sm` for dense rows, `md` (default) everywhere else, `lg` for hero headers. */
  readonly size = input<'sm' | 'md' | 'lg'>('md');

  label = () => titleCase(this.type());
  color = () => typeColorVar(this.type());
  /** Types whose colour is dark enough for white text. */
  lightText = () => LIGHT_TEXT.has(String(this.type()).toLowerCase());
  bg = () =>
    this.lightText()
      ? `linear-gradient(135deg, ${this.color()}, color-mix(in srgb, ${this.color()} 78%, #000))`
      : `linear-gradient(135deg, ${this.color()}, color-mix(in srgb, ${this.color()} 94%, #000))`;
}
