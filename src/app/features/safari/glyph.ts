/**
 * The few signs only this page needs. The shared icon set is part of the start of the app, so
 * they stay here. Shapes from Lucide (ISC), but for the ball.
 */
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type Glyph = 'steps' | 'ball' | 'bag' | 'tent' | 'bait' | 'glass';

@Component({
  selector: 'pv-safari-glyph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="0 0 24 24">
      @switch (name()) {
        @case ('steps') {
          <path
            d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0ZM20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0ZM16 17h4M4 13h4"
          />
        }
        @case ('ball') {
          <path d="M3 12a9 9 0 0 1 18 0Z" class="lid" />
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18" />
          <circle cx="12" cy="12" r="2.6" class="button" />
        }
        @case ('bag') {
          <path
            d="M4 10a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM8 10h8M8 18h8M8 22v-6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v6M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"
          />
        }
        @case ('tent') {
          <path d="M3.5 21 14 3M20.5 21 10 3M15.5 21 12 15l-3.5 6M2 21h20" />
        }
        @case ('glass') {
          <path
            d="M10 10h4M19 7V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3M20 21a2 2 0 0 0 2-2v-3.851c0-1.39-2-2.962-2-4.829V8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v11a2 2 0 0 0 2 2ZM22 16H2M4 21a2 2 0 0 1-2-2v-3.851c0-1.39 2-2.962 2-4.829V8a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v11a2 2 0 0 1-2 2ZM9 7V4a1 1 0 0 0-1-1H6a1 1 0 0 0-1 1v3"
          />
        }
        @case ('bait') {
          <path
            d="M12 20.9c1.5 0 2.8 1.1 4 1.1 3 0 6-8 6-12.2A4.9 4.9 0 0 0 17 5c-2.2 0-4 1.4-5 2-1-.6-2.8-2-5-2a4.9 4.9 0 0 0-5 4.8C2 14 5 22 8 22c1.3 0 2.5-1.1 4-1.1ZM10 2c1 .5 2 2 2 5"
          />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: 1.1em;
      height: 1.1em;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .lid {
      fill: color-mix(in srgb, var(--danger) 75%, transparent);
    }
    .button {
      fill: var(--bg);
    }
  `,
})
export class SafariGlyphComponent {
  readonly name = input.required<Glyph>();
}
