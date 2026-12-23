/** The last 30 days: a grid of pages, and what can be done with the chosen one. */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  viewChild,
} from '@angular/core';
import { I18nFormat } from '../../core/i18n/i18n-format';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { IconComponent } from '../../core/ui/icon/icon';
import { shareOrCopy } from '../../core/ui/share';
import { ToastService } from '../../core/ui/toast/toast.service';
import { buildDaybookShare } from '../../game/modes/daybook/share';
import type { DaybookMeta } from '../../game/modes/daybook/types';
import { daySentence, recordDays, starText, type DayMark } from './days';
import { toastShare } from './share-toast';

/**
 * Inputs: `meta.history` (newest first, `complete: false` = unfinished) and `today`. Days before
 * the first page are left out.
 * Outputs: `practise` = a day from the first page up to yesterday, `back`.
 */
@Component({
  selector: 'pv-daybook-archive',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IconComponent],
  templateUrl: './archive.html',
  styleUrl: './archive.scss',
})
export class DaybookArchiveComponent {
  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly toasts = inject(ToastService);

  readonly meta = input.required<DaybookMeta>();
  readonly today = input.required<string>();
  /** Day of the unfinished page: it cannot be practised while it still scores. */
  readonly unfinished = input<string | null>(null);
  readonly practise = output<string>();
  readonly back = output<void>();

  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');

  protected readonly days = computed(() =>
    recordDays(this.meta().history, this.today()).map((mark) => {
      const date = this.format.date(mark.day, { weekday: 'short', day: 'numeric', month: 'short' });
      const [key, params] = daySentence(mark, date);
      return {
        ...mark,
        label: this.i18n.t(key, params),
        date,
        weekday: this.format.date(mark.day, { weekday: 'short' }),
        num: Number(mark.day.slice(8)),
        text: starText(mark.stars),
      };
    }),
  );
  /** Today, until another day is picked. */
  protected readonly selected = linkedSignal(() => this.today());
  protected readonly chosen = computed(
    () => this.days().find((d) => d.day === this.selected()) ?? this.days().at(-1) ?? null,
  );

  /** One tab stop; the arrows move between the days. */
  protected key(event: KeyboardEvent, index: number): void {
    const cells = [...(this.grid()?.nativeElement.querySelectorAll('button') ?? [])];
    const top = cells[0]?.offsetTop;
    const columns = cells.filter((c) => c.offsetTop === top).length || 1;
    const step =
      { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key] ?? 0;
    const next = cells[index + step];
    if (!step || !next) return;
    event.preventDefault();
    this.selected.set(this.days()[index + step]!.day);
    next.focus();
  }

  protected async share(mark: DayMark): Promise<void> {
    if (!mark.entry) return;
    const text = buildDaybookShare(
      { day: mark.day, scores: mark.entry.scores },
      {
        t: (key, params) => this.i18n.t(key, params),
        plural: (count, one, other) => this.i18n.plural(count, one, other),
        date: (key) => (this.i18n.isGerman() ? this.format.date(key) : key),
      },
    );
    toastShare(this.toasts, await shareOrCopy({ text }));
  }
}
