import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { RadioGroupDirective } from '../../../core/ui/radio-group/radio-group';
import { SeededRng } from '../../../core/utils/rng';
import { randomSeed } from '../../../game/rpg/random';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { randomLook } from '../../../game/rpg/trainer/look-codec';
import { FaceComponent } from './face';
import { LOOK_TABS, lookGroups, type LookOption, type LookTab } from './look-options';
import { LookPreviewComponent } from './look-preview';
import { WalkerComponent } from './walker';

/**
 * Design a trainer: a live preview, one tab per part and option buttons that show the result. It
 * holds no look of its own: every choice is reported and comes back through `look`.
 */
@Component({
  selector: 'pv-look-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RadioGroupDirective, FaceComponent, WalkerComponent, LookPreviewComponent],
  template: `
    <div class="le">
    <div class="le-side">
      <pv-look-preview [look]="look()" />
      <button type="button" class="le-dice" (click)="surprise()">
        <span aria-hidden="true">🎲</span> {{ 'Surprise me' | t }}
      </button>
    </div>
    <div class="le-main">
      <!-- eslint-disable-next-line @angular-eslint/template/interactive-supports-focus -->
      <div class="le-tabs" role="tablist" [attr.aria-label]="'Parts of the look' | t" (keydown)="onTabKey($event)">
        @for (t of tabs(); track t.id) {
          <button
            type="button"
            role="tab"
            [id]="'le-tab-' + t.id"
            aria-controls="le-panel"
            [attr.aria-selected]="tab() === t.id"
            [attr.tabindex]="tab() === t.id ? 0 : -1"
            (click)="chosen.set(t.id)"
          >{{ t.label | t }}</button>
        }
      </div>
      <div class="le-panel" role="tabpanel" id="le-panel" [attr.aria-labelledby]="'le-tab-' + tab()">
        @for (g of groups(); track g.label) {
          <div class="le-group">
            <span class="le-label" aria-hidden="true">{{ g.label | t }}</span>
            <div class="le-options" [class.swatches]="g.show === 'swatch'" pvRadioGroup [attr.aria-label]="g.label | t">
              @for (o of g.options; track o.name; let i = $index) {
                <button
                  type="button"
                  role="radio"
                  class="le-option"
                  [attr.aria-checked]="o.checked"
                  [attr.tabindex]="o.checked || (i === 0 && !anyChecked(g.options)) ? 0 : -1"
                  [attr.aria-label]="o.proper ? o.name : (o.name | t)"
                  [title]="o.proper ? o.name : (o.name | t)"
                  (click)="changed.emit(o.next)"
                >
                  @switch (g.show) {
                    @case ('face') { <pv-face [look]="o.art" /> }
                    @case ('front') { <pv-walker [look]="o.art" [walking]="false" /> }
                    @case ('back') { <pv-walker [look]="o.art" facing="up" [walking]="false" /> }
                    @case ('swatch') { <span class="le-swatch" [style.background]="o.hex"></span> }
                  }
                  @if (g.show === 'swatch' || g.show === 'back') { <span class="le-name">{{ o.name | t }}</span> }
                  <span class="le-check" aria-hidden="true">✓</span>
                </button>
              }
            </div>
          </div>
        }
      </div>
    </div>
    </div>
    <p class="sr-only" aria-live="polite">{{ rolled() ? ('A new look, rolled for you.' | t) : '' }}</p>
  `,
  styleUrl: './look-editor.scss',
})
export class LookEditorComponent {
  readonly look = input.required<TrainerLook>();
  /** Offer the six presets as a first tab (where no preset row surrounds the editor). */
  readonly presets = input(false);
  readonly changed = output<TrainerLook>();

  protected readonly tabs = computed(() => LOOK_TABS.filter((t) => this.presets() || t.id !== 'presets'));
  protected readonly chosen = signal<LookTab | null>(null);
  protected readonly tab = computed(() => this.chosen() ?? this.tabs()[0]!.id);
  protected readonly groups = computed(() => lookGroups(this.tab(), this.look()));
  protected readonly rolled = signal(false);

  protected anyChecked(options: readonly LookOption[]): boolean {
    return options.some((o) => o.checked);
  }

  protected surprise(): void {
    this.rolled.set(true);
    this.changed.emit(randomLook(new SeededRng(randomSeed())));
  }

  /** Arrow keys / Home / End move between tabs, as in any tab list. */
  protected onTabKey(e: KeyboardEvent): void {
    const tabs = this.tabs();
    const i = tabs.findIndex((t) => t.id === this.tab());
    const next =
      e.key === 'ArrowRight' ? (i + 1) % tabs.length
      : e.key === 'ArrowLeft' ? (i + tabs.length - 1) % tabs.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? tabs.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    this.chosen.set(tabs[next]!.id);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }
}
