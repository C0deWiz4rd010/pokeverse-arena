import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { SfxService } from '../../../core/audio/sfx.service';
import { HapticsService } from '../../../core/haptics/haptics.service';
import {
  SpeciesNamePipe,
  SpeciesNamesService,
  MoveNamePipe,
} from '../../../core/api/species-names';
import { I18nFormat } from '../../../core/i18n/i18n-format';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { safeGet } from '../../../core/storage/safe-storage';
import { ToastService } from '../../../core/ui/toast/toast.service';
import { shareOrCopy } from '../../../core/ui/share';
import { dailyNumber } from '../../../game/daily/daily';
import {
  buildHighlightShare,
  REASON_LABELS,
  type ScoredMoment,
} from '../../../game/battle/highlight';
import { impactOf } from '../../../game/battle/impact';

type ReplayPhase = 'rest' | 'windup' | 'impact' | 'settle';

const WINDUP_MS = 420;
const SETTLE_MS = 500;
/** With reduced motion the bar shows "before" this long, then jumps to "after". */
const STILL_MS = 600;

/** The battle speed the player chose; the replay runs at the same pace. */
function storedSpeed(): number {
  const v = Number(safeGet('pv:battle:speed'));
  return v === 2 || v === 3 ? v : 1;
}

/** "Play of the Battle": the one move of a won fight, to watch again and to share. */
@Component({
  selector: 'pv-highlight-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, MoveNamePipe],
  templateUrl: './highlight-card.html',
  styleUrl: './highlight-card.scss',
})
export class HighlightCardComponent {
  readonly moment = input.required<ScoredMoment>();
  /** English name of the mode the fight belongs to; translated here. */
  readonly modeLabel = input('Tournament');
  /** The day key of a Daily battle: the shared text then names no Pokémon and no move. */
  readonly dailyKey = input<string | null>(null);

  private readonly i18n = inject(I18nService);
  private readonly format = inject(I18nFormat);
  private readonly species = inject(SpeciesNamesService);
  private readonly sfx = inject(SfxService);
  private readonly haptics = inject(HapticsService);
  private readonly toasts = inject(ToastService);

  protected readonly phase = signal<ReplayPhase>('rest');
  protected readonly spoken = signal<readonly (string | number)[] | null>(null);
  private timers: ReturnType<typeof setTimeout>[] = [];

  protected readonly reason = computed(() => REASON_LABELS[this.moment().reason]);
  protected readonly impact = computed(() => {
    const m = this.moment();
    return impactOf({
      lost: m.share * m.maxHp,
      maxHp: m.maxHp,
      crit: m.crit,
      effectiveness: m.effectiveness,
      ko: m.ko,
    });
  });
  protected readonly lost = computed(() => Math.round(this.moment().share * this.moment().maxHp));
  protected readonly percent = computed(() => Math.round(this.moment().share * 100));
  protected readonly hpPct = computed(() => {
    const m = this.moment();
    const phase = this.phase();
    const hp = phase === 'windup' || phase === 'impact' ? m.hpBefore : m.hpAfter;
    return m.maxHp > 0 ? Math.round((hp / m.maxHp) * 100) : 0;
  });
  protected readonly still = computed(() => this.haptics.reducedMotion());

  constructor() {
    inject(DestroyRef).onDestroy(() => this.clear());
  }

  protected replay(): void {
    if (this.phase() !== 'rest') return;
    this.clear();
    const m = this.moment();
    const speed = storedSpeed();
    this.spoken.set(null);
    this.phase.set('windup');
    if (this.still()) {
      this.after(STILL_MS / speed, () => {
        this.strike(speed);
        this.finish(m);
      });
      return;
    }
    this.after(WINDUP_MS / speed, () => {
      this.phase.set('impact');
      this.strike(speed);
      this.after(this.impact().freezeMs / speed, () => {
        this.phase.set('settle');
        this.after(SETTLE_MS / speed, () => this.finish(m));
      });
    });
  }

  protected async share(): Promise<void> {
    const m = this.moment();
    const daily = this.dailyKey();
    const text = buildHighlightShare(
      m,
      {
        mode: this.i18n.t(this.modeLabel()),
        attacker: this.species.name(m.attacker.name),
        target: this.species.name(m.target.name),
        move: this.species.move(m.move),
        daily:
          daily === null
            ? undefined
            : {
                number: dailyNumber(daily),
                date: this.i18n.isGerman() ? this.format.date(daily) : daily,
              },
      },
      { t: (key, params) => this.i18n.t(key, params) },
    );
    const outcome = await shareOrCopy({ text });
    if (outcome === 'copied') {
      this.toasts.show({
        title: 'Moment copied to clipboard',
        text: 'Paste it anywhere and show it off.',
        icon: 'copy',
        kind: 'info',
      });
    } else if (outcome === 'failed') {
      this.toasts.show({
        title: 'Could not copy the result',
        icon: 'triangle-alert',
        kind: 'info',
      });
    }
  }

  private strike(speed: number): void {
    this.sfx.impact({ type: this.moment().moveType, impact: this.impact(), speed });
  }

  private finish(m: ScoredMoment): void {
    this.phase.set('rest');
    this.spoken.set([
      this.species.name(m.attacker.name),
      this.species.move(m.move),
      this.species.name(m.target.name),
      this.percent(),
    ]);
  }

  private after(ms: number, run: () => void): void {
    this.timers.push(setTimeout(run, ms));
  }

  private clear(): void {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
  }
}
