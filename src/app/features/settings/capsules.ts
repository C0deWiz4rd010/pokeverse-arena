import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { LocaleNumberPipe } from '../../core/i18n/i18n.pipes';
import { IconComponent } from '../../core/ui/icon/icon';
import {
  MAX_AUTO,
  MAX_NAME,
  MAX_OWN,
  type AutoReason,
  type CapsuleMeta,
} from '../../game/save/capsules';
import { CapsulesService } from './capsules.service';

const KILOBYTES: Intl.NumberFormatOptions = {
  style: 'unit',
  unit: 'kilobyte',
  maximumFractionDigits: 0,
};

const REASONS: Readonly<Record<AutoReason, string>> = {
  restore: 'Before bringing back a capsule',
  import: 'Before importing a save',
  reset: 'Before resetting all progress',
};

/** The part of the settings page about copies of the save that stay in this browser. */
@Component({
  selector: 'pv-capsules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LocaleNumberPipe, IconComponent],
  templateUrl: './capsules.html',
  styleUrl: './capsules.scss',
  // Another tab may have kept or deleted a capsule meanwhile.
  host: { '(document:visibilitychange)': 'reread()' },
})
export class CapsulesComponent {
  protected readonly svc = inject(CapsulesService);
  private readonly injector = inject(Injector);
  private readonly count = viewChild<ElementRef<HTMLElement>>('count');

  protected readonly reasons = REASONS;
  protected readonly maxOwn = MAX_OWN;
  protected readonly maxAuto = MAX_AUTO;
  protected readonly maxName = MAX_NAME;
  protected readonly kilobytes = KILOBYTES;
  protected readonly own = computed(
    () => this.svc.list()?.filter((c) => c.kind === 'mine').length ?? 0,
  );
  protected readonly full = computed(() => this.own() >= MAX_OWN);

  constructor() {
    void this.svc.refresh();
    afterNextRender(() => this.svc.announceReplaced());
  }

  protected reread(): void {
    if (document.visibilityState === 'visible') void this.svc.refresh();
  }

  protected async keep(event: Event, name: HTMLInputElement): Promise<void> {
    event.preventDefault();
    if (this.full()) return;
    if (await this.svc.keep(name.value)) name.value = '';
  }

  protected async remove(c: CapsuleMeta): Promise<void> {
    if (!(await this.svc.remove(c))) return;
    // The pressed button is gone; the count above the list says what is left.
    afterNextRender(() => this.count()?.nativeElement.focus(), { injector: this.injector });
  }

  /** At least 1: an almost new game is not "0 kB". */
  protected size(c: CapsuleMeta): number {
    return Math.max(1, c.size / 1000);
  }
}
