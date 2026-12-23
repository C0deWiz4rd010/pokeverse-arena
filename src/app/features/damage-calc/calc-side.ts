/** One of the two Pokémon of the damage calculator: who it is and everything set on it. */
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MoveNamePipe, SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { titleCase } from '../../core/ui/format';
import { SpinnerComponent } from '../../core/ui/spinner/spinner';
import { StateComponent } from '../../core/ui/state/state';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { NATURES } from '../../core/utils/natures';
import { isAbilityId } from '../../game/engine/abilities';
import { HELD_ITEMS, type ItemId } from '../../game/engine/items';
import { MAX_STAGE, MIN_STAGE, type BoostableStat } from '../../game/engine/stat-stages';
import { DamageCalcService, type CalcSide } from './damage-calc.service';

const STAGE_STATS: readonly { stat: BoostableStat; label: string }[] = [
  { stat: 'attack', label: 'Attack' },
  { stat: 'defense', label: 'Defense' },
  { stat: 'special-attack', label: 'Sp. Atk' },
  { stat: 'special-defense', label: 'Sp. Def' },
  { stat: 'speed', label: 'Speed' },
];

@Component({
  selector: 'pv-calc-side',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    SpeciesNamePipe,
    MoveNamePipe,
    SpinnerComponent,
    StateComponent,
    TypeBadgeComponent,
  ],
  templateUrl: './calc-side.html',
  styleUrl: './calc-side.scss',
})
export class CalcSideComponent {
  readonly side = input.required<CalcSide>();
  readonly kind = input.required<'attacker' | 'target'>();

  private readonly calc = inject(DamageCalcService);
  private readonly names = inject(SpeciesNamesService);
  protected readonly i18n = inject(I18nService);

  protected readonly team = this.calc.team;
  protected readonly natures = NATURES;
  protected readonly items = HELD_ITEMS;
  protected readonly stageStats = STAGE_STATS;
  protected readonly titleCase = titleCase;
  /** The typed text could not be a Pokémon name. */
  protected readonly badName = signal(false);

  protected readonly mon = computed(() => this.side().mon());
  protected readonly id = computed(() => `calc-${this.kind()}`);
  protected readonly displayName = computed(() => {
    const mon = this.mon();
    return mon ? mon.nickname || this.names.name(mon.dto.name) : '';
  });
  protected readonly abilities = computed(
    () => this.mon()?.dto.abilities.map((a) => a.ability.name) ?? [],
  );
  protected readonly abilityWorks = computed(() => isAbilityId(this.side().ability()));
  protected readonly teraType = computed(() => {
    const base = this.mon()?.base;
    return base ? (base.teraType ?? base.types[0]!) : 'normal';
  });
  protected readonly usual = computed(() => this.mon()?.base.moves.map((m) => m.name) ?? []);
  protected readonly learnable = computed(() => {
    const mon = this.mon();
    return mon ? this.calc.learnable(mon) : [];
  });

  protected pickTyped(event: Event, field: HTMLInputElement): void {
    event.preventDefault();
    if (!field.value.trim()) return;
    const ok = this.calc.pickTyped(this.side(), field.value);
    this.badName.set(!ok);
    if (ok) field.value = '';
  }

  protected pickSlot(select: HTMLSelectElement): void {
    const slot = Number(select.value);
    // the list is an action, not a state: the next pick of the same member must fire again
    const picked = select.value !== '';
    select.value = '';
    if (!picked) return;
    this.badName.set(false);
    void this.calc.loadSlot(this.side(), slot);
  }

  protected pickMove(event: Event): void {
    void this.calc.pickMove(this.side(), value(event));
  }

  protected readonly retryMove = () => void this.calc.pickMove(this.side(), this.side().moveName());

  /** The pressed button disappears, so the focus goes to what it was about first. */
  protected tryAgain(next: HTMLElement, retry: () => void): void {
    next.focus();
    retry();
  }

  protected setLevel(event: Event): void {
    const field = event.target as HTMLInputElement;
    const level = clamp(Number(field.value), 1, 100, this.side().level());
    this.side().level.set(level);
    field.value = String(level);
  }

  protected setHp(event: Event): void {
    const field = event.target as HTMLInputElement;
    const hp = clamp(Number(field.value), 1, 100, this.side().hpPercent());
    this.side().hpPercent.set(hp);
    field.value = String(hp);
  }

  protected setNature(event: Event): void {
    this.side().nature.set(value(event));
  }

  protected setAbility(event: Event): void {
    this.side().ability.set(value(event));
  }

  protected setItem(event: Event): void {
    this.side().item.set(value(event) as ItemId | '');
  }

  protected setStatus(event: Event): void {
    this.side().status.set(value(event) as 'none' | 'burn' | 'paralysis' | 'poison');
  }

  protected setTera(event: Event): void {
    this.side().tera.set((event.target as HTMLInputElement).checked);
  }

  protected stage(stat: BoostableStat): string {
    const n = this.side().stages()[stat] ?? 0;
    return n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0';
  }

  protected atLimit(stat: BoostableStat, delta: 1 | -1): boolean {
    const n = this.side().stages()[stat] ?? 0;
    return delta > 0 ? n >= MAX_STAGE : n <= MIN_STAGE;
  }

  protected step(stat: BoostableStat, delta: 1 | -1): void {
    if (this.atLimit(stat, delta)) return;
    this.side().stages.update((s) => ({ ...s, [stat]: (s[stat] ?? 0) + delta }));
  }
}

function value(event: Event): string {
  return (event.target as HTMLSelectElement).value;
}

function clamp(n: number, min: number, max: number, fallback: number): number {
  return Number.isFinite(n) && n !== 0 ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}
