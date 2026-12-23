import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { SpeciesNamesService } from '../../api/species-names';
import { I18nService } from '../../i18n/i18n.service';
import { TypeBadgeComponent } from '../type-badge/type-badge';
import { IconComponent } from '../icon/icon';
import type { IconName } from '../icon/icons.data';
import { titleCase, typeColorVar } from '../format';
import type { BattleMove, DamageClass } from '../../../game/engine';
import { effectivenessRuled, type BattleRules } from '../../../game/engine/rules';
import type { PokemonType } from '../../utils/type-chart';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

interface EffInfo {
  readonly mult: number;
  readonly tier: 'immune' | 'resist' | 'neutral' | 'super';
  readonly label: string;
}

const CAT_META: Record<DamageClass, { icon: IconName; label: string }> = {
  physical: { icon: 'sword', label: 'Physical' },
  special: { icon: 'sparkles', label: 'Special' },
  status: { icon: 'wand-sparkles', label: 'Status' },
};

/**
 * A polished, type-colored attack button shared by the Battle Arena and
 * Tournaments. Shows the move at a glance (type, power, accuracy, damage
 * class) and reveals a rich tooltip on hover/focus — including live
 * effectiveness against the current defender when its types are supplied.
 */
@Component({
  selector: 'pv-move-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, TypeBadgeComponent, IconComponent],
  template: `
    <button
      class="mv"
      type="button"
      [style.--c]="color()"
      [disabled]="disabled()"
      [class.pressed]="pressed()"
      [attr.aria-pressed]="pressed()"
      [attr.aria-label]="ariaLabel()"
      [attr.aria-describedby]="tipId"
      (click)="pick()"
    >
      <span class="mv-glow" aria-hidden="true"></span>

      <span class="mv-head">
        <span class="mv-name">{{ label() }}</span>
        @if (hotkey() !== null) {
          <kbd class="mv-key" aria-hidden="true">{{ hotkey() }}</kbd>
        }
        <span class="mv-cat" [attr.data-cat]="move().damageClass" [title]="cat().label | t">
          <pv-icon [name]="cat().icon" />
        </span>
      </span>

      <span class="mv-foot" aria-hidden="true">
        <!-- the badge sits beside the type: in the name row it would break long names -->
        <span class="mv-type">
          <pv-type-badge [type]="move().type" />
          @if (eff(); as e) {
            <span class="mv-eff" [attr.data-tier]="e.tier">{{ effShort(e.mult) }}</span>
          }
        </span>
        <span class="mv-stats">
          <span class="stat" [attr.title]="'Power' | t"
            ><pv-icon name="sword" /> {{ move().power || '—' }}</span
          >
          <span class="stat" [attr.title]="'Accuracy' | t"
            ><pv-icon name="target" /> {{ accLabel() }}</span
          >
          @if (ppLeftLabel(); as pp) {
            <span class="stat pp" [attr.data-pp]="ppState()" [attr.title]="'PP left' | t">{{
              'PP {0}' | t: [pp]
            }}</span>
          }
        </span>
      </span>
    </button>

    <!-- on the corner, so marking a move never takes room from its name -->
    @if (pressed()) {
      <span class="mv-check" aria-hidden="true"><pv-icon name="check" /></span>
    }

    <!-- Touch screens have no hover: this toggle opens the details instead (shown via CSS
         only where hover is unavailable). The tooltip sits OUTSIDE the button, so the
         button's overflow clipping can never cut it off. -->
    <button
      class="mv-info"
      type="button"
      [attr.aria-expanded]="tipOpen()"
      [attr.aria-controls]="tipId"
      [attr.aria-label]="'Move details' | t"
      (click)="toggleTip()"
    >
      <pv-icon name="info" />
    </button>

    <span
      #tip
      class="tip"
      role="tooltip"
      [id]="tipId"
      [class.open]="tipOpen()"
      [style.--tip-shift]="tipShift()"
    >
      <span class="tip-head">
        <span class="tip-icon" aria-hidden="true"><pv-icon [name]="cat().icon" /></span>
        <span class="tip-titles">
          <span class="tip-title">{{ label() }}</span>
          <span class="tip-sub">{{ titleCase(move().type) | t }} · {{ cat().label | t }}</span>
        </span>
      </span>

      <span class="tip-desc">{{ blurb() }}</span>

      <span class="tip-grid">
        <span class="cell"
          ><i>{{ 'Power' | t }}</i
          ><b>{{ move().power || '—' }}</b></span
        >
        <span class="cell"
          ><i>{{ 'Accuracy' | t }}</i
          ><b>{{ accLabel() }}</b></span
        >
        @if (ppLeftLabel(); as left) {
          <span class="cell"
            ><i>{{ 'PP left' | t }}</i
            ><b>{{ left }}</b></span
          >
        } @else if (ppLabel()) {
          <span class="cell"
            ><i>{{ 'Max PP' | t }}</i
            ><b>{{ ppLabel() }}</b></span
          >
        }
        @if (priorityLabel()) {
          <span class="cell"
            ><i>{{ 'Priority' | t }}</i
            ><b>{{ priorityLabel() }}</b></span
          >
        }
      </span>

      @if (eff(); as e) {
        <span class="tip-eff" [attr.data-tier]="e.tier"
          >{{ effShort(e.mult) }} · {{ e.label | t }}</span
        >
      }
    </span>
  `,
  styleUrl: './move-button.scss',
  host: {
    // the type colour is also needed by the tooltip and info toggle (siblings of the button)
    '[style.--c]': 'color()',
    '(mouseenter)': 'placeTip()',
    '(focusin)': 'placeTip()',
    '(keydown.escape)': 'closeTip()',
    '(document:pointerdown)': 'onOutside($event)',
  },
})
export class MoveButtonComponent {
  readonly move = input.required<BattleMove>();
  readonly defenderTypes = input<readonly PokemonType[]>();
  readonly rules = input<BattleRules>();
  readonly disabled = input(false);
  /** Optional 1–4 hotkey shown as a keycap (battle keyboard control). */
  readonly hotkey = input<number | null>(null);
  /** PP the move has left in this battle (null: not tracked, only the maximum is shown). */
  readonly ppLeft = input<number | null>(null);

  /** The move is only marked here and confirmed elsewhere (null: a press uses it at once). */
  readonly pressed = input<boolean | null>(null);

  readonly picked = output<void>();

  private static nextId = 0;
  /** Unique id linking the button to its tooltip (`aria-describedby`). */
  protected readonly tipId = `pv-move-tip-${MoveButtonComponent.nextId++}`;

  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly tipEl = viewChild<ElementRef<HTMLElement>>('tip');
  /** Tooltip pinned open by a tap on the info toggle (touch screens). */
  protected readonly tipOpen = signal(false);
  /** Horizontal nudge that keeps the tooltip inside the viewport (e.g. "-36px"). */
  protected readonly tipShift = signal('0px');
  protected readonly titleCase = titleCase;
  protected readonly color = computed(() => typeColorVar(this.move().type));
  protected readonly cat = computed(() => CAT_META[this.move().damageClass]);
  protected readonly label = computed(() => this.names.move(this.move().name));
  protected readonly accLabel = computed(() => {
    const a = this.move().accuracy;
    return a > 0 ? `${a}%` : '—';
  });

  /** Maximum PP of the move (from the move data), only when the move tracks PP. */
  protected readonly ppLabel = computed(() => {
    const pp = this.move().pp;
    return pp !== undefined && Number.isFinite(pp) ? `${pp}` : null;
  });

  /** "left/max" (e.g. "3/10") when the battle supplies the remaining PP. */
  protected readonly ppLeftLabel = computed(() => {
    const left = this.ppLeft();
    const max = this.ppLabel();
    if (left === null || !Number.isFinite(left)) return null;
    return max === null ? `${Math.max(0, left)}` : `${Math.max(0, left)}/${max}`;
  });

  /** 'empty' at 0 PP, 'low' at a quarter or less, else null (styles the PP chip). */
  protected readonly ppState = computed<'empty' | 'low' | null>(() => {
    const left = this.ppLeft();
    const max = this.move().pp;
    if (left === null || !Number.isFinite(left)) return null;
    if (left <= 0) return 'empty';
    return max !== undefined && Number.isFinite(max) && left <= max / 4 ? 'low' : null;
  });

  /** Signed priority bracket label, only when non-zero. */
  protected readonly priorityLabel = computed(() => {
    const p = this.move().priority ?? 0;
    if (p === 0) return null;
    return p > 0 ? `+${p}` : `${p}`;
  });

  /** A short scouting blurb generated from the move's profile. */
  protected readonly blurb = computed(() => {
    const mv = this.move();
    const t = (text: string, params?: readonly unknown[]) => this.i18n.t(text, params);
    const type = t(titleCase(mv.type));
    if (mv.damageClass === 'status' || mv.power <= 0) {
      return t('A {0}-type status move — sways the battle without dealing direct damage.', [type]);
    }
    const punch =
      mv.power >= 120
        ? 'a devastating hit'
        : mv.power >= 90
          ? 'a powerful hit'
          : mv.power >= 60
            ? 'a solid hit'
            : 'a quick hit';
    const acc =
      mv.accuracy === 0 ? t(' and never misses') : mv.accuracy < 85 ? t(' but risky to land') : '';
    const first = (mv.priority ?? 0) > 0 ? t(' It strikes first in a pinch.') : '';
    const kind = t(this.cat().label).toLowerCase();
    return `${t('A {0}-type {1} move', [type, kind])} — ${t(punch)}${acc}.${first}`;
  });

  /** Live effectiveness against the defender, when its types are provided. */
  protected readonly eff = computed<EffInfo | null>(() => {
    const defenders = this.defenderTypes();
    const mv = this.move();
    if (!defenders?.length || mv.power <= 0) return null;
    const mult = effectivenessRuled(mv.type, defenders, this.rules());
    if (mult === 0) return { mult, tier: 'immune', label: 'No effect' };
    if (mult > 1) return { mult, tier: 'super', label: 'Super effective' };
    if (mult < 1) return { mult, tier: 'resist', label: 'Not very effective' };
    return { mult, tier: 'neutral', label: 'Neutral' };
  });

  protected readonly ariaLabel = computed(() => {
    const mv = this.move();
    const e = this.eff();
    const t = (text: string, params?: readonly unknown[]) => this.i18n.t(text, params);
    const base = t('{0}, {1} {2} move, power {3}', [
      this.label(),
      t(this.cat().label),
      t(titleCase(mv.type)),
      mv.power || t('none'),
    ]);
    const withEff = e && e.tier !== 'neutral' ? `${base}, ${t(e.label)}` : base;
    const left = this.ppLeft();
    const max = mv.pp;
    if (left === null || !Number.isFinite(left)) return withEff;
    return max !== undefined && Number.isFinite(max)
      ? `${withEff}, ${t('{0} of {1} PP left', [Math.max(0, left), max])}`
      : withEff;
  });

  protected effShort(mult: number): string {
    if (mult === 0) return '×0';
    if (mult === 0.25) return '×¼';
    if (mult === 0.5) return '×½';
    return `×${mult}`;
  }

  protected pick(): void {
    this.tipOpen.set(false);
    this.picked.emit();
  }

  protected toggleTip(): void {
    if (!this.tipOpen()) this.placeTip();
    this.tipOpen.update((v) => !v);
  }

  protected closeTip(): void {
    this.tipOpen.set(false);
  }

  /** A tap anywhere outside this move closes a pinned tooltip. */
  protected onOutside(event: Event): void {
    if (!this.tipOpen()) return;
    if (event.target instanceof Node && this.host.nativeElement.contains(event.target)) return;
    this.tipOpen.set(false);
  }

  /**
   * The tooltip is centred over the button; near a screen edge (2-column move grid on a
   * phone) it is nudged sideways so it stays fully inside the viewport (8px margin).
   */
  protected placeTip(): void {
    if (typeof window === 'undefined') return;
    const rect = this.host.nativeElement.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    if (!vw || !rect.width) return;
    const margin = 8;
    const width = Math.min(this.tipEl()?.nativeElement.offsetWidth || 248, vw - 2 * margin);
    const left = rect.left + rect.width / 2 - width / 2;
    const shift = Math.min(Math.max(left, margin), vw - margin - width) - left;
    this.tipShift.set(`${Math.round(shift)}px`);
  }
}
