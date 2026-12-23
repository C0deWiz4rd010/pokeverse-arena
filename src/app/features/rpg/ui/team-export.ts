import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase } from '../../../core/ui/format';
import { abilityById, isAbilityId } from '../../../game/engine';
import { toExport } from '../../../game/rpg/export';
import type { PartyMon } from '../../../game/rpg/rpg-types';
import { MAX_TEAM, TeamBuilderService } from '../../team-builder/team-builder.service';
import { RpgService } from '../rpg.service';
import { IndividualService } from '../state/individual.service';

/** Copying the party and box into the Team Builder. The Adventure itself does not change. */
@Component({
  selector: 'pv-team-export',
  host: { '(keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  template: `
    <section class="sum" aria-labelledby="export-title">
      <div class="row">
        <h2 class="title" id="export-title" tabindex="-1" #title>{{ 'Copy to Team Builder' | t }}</h2>
        <button type="button" class="btn-s close" data-pad-back (click)="back()">{{ 'Back' | t }}</button>
      </div>
      <p class="sub">{{ 'Held items and shininess stay in the Adventure.' | t }}</p>
      <p class="status" role="status" aria-live="polite">{{ status() }}</p>

      <ul class="list">
        @for (row of rows(); track row.uid) {
          <li>
            <label [class.off]="row.disabled">
              <input type="checkbox" [checked]="row.checked" [disabled]="row.disabled" (change)="toggle(row.uid)" />
              <img decoding="async" [src]="row.sprite" alt="" width="48" height="48" />
              <span class="who">
                <strong>{{ row.name }} <span class="sub">{{ 'Lv{0}' | t: [row.level] }}</span></strong>
                @if (row.nature || row.ability) {
                  <span class="sub">{{ row.nature | t }}{{ row.nature && row.ability ? ' · ' : '' }}{{ row.ability | t }}</span>
                }
                @if (row.moves) { <span class="sub">{{ row.moves }}</span> }
                @if (row.there) { <span class="there">{{ 'Already there' | t }}</span> }
              </span>
            </label>
          </li>
        }
      </ul>

      <div class="row end">
        @if (copied()) {
          <button type="button" class="btn-s" (click)="openBuilder()">{{ 'Open Team Builder' | t }}</button>
        }
        <button type="button" class="btn-s primary confirm" [disabled]="busy() || !picked().length" (click)="copy()">{{ 'Copy' | t }}</button>
      </div>
    </section>
  `,
  styleUrl: './individual.scss',
  styles: `
    .sum { display: grid; gap: 0.6rem; min-width: 0; }
    .close { margin-left: auto; }
    .status { font-weight: 700; font-size: 0.9rem; color: var(--accent-3); }
    .list { display: grid; gap: 0.4rem; list-style: none; margin: 0; padding: 0; }
    label {
      display: grid; grid-template-columns: 44px 48px minmax(0, 1fr); gap: 0.5rem; align-items: center;
      min-height: 56px; padding: 0.3rem 0.5rem; cursor: pointer;
      border-radius: var(--radius-sm); border: 1px solid var(--glass-border); background: var(--surface);
    }
    label.off { opacity: 0.6; cursor: not-allowed; }
    input { width: 1.4rem; height: 1.4rem; margin: 0; justify-self: center; }
    .who { display: grid; min-width: 0; overflow-wrap: anywhere; }
    .there { font-size: 0.8rem; font-weight: 700; }
    .btn-s { min-height: 44px; }
  `,
})
export class TeamExportComponent {
  readonly closed = output<void>();

  private readonly svc = inject(RpgService);
  private readonly builder = inject(TeamBuilderService);
  private readonly individuals = inject(IndividualService);
  private readonly names = inject(SpeciesNamesService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  /** The saved roster has loaded: only then is it known what fits and what is there. */
  private readonly ready = signal(false);
  private readonly selected = signal<ReadonlySet<string>>(new Set());
  protected readonly busy = signal(false);
  protected readonly copied = signal(false);
  private readonly result = signal<Awaited<ReturnType<TeamBuilderService['addStored']>> | null>(null);

  private readonly mons = computed(() => [...this.svc.party(), ...(this.svc.game()?.box ?? [])]);
  private readonly free = computed(() =>
    Math.max(0, MAX_TEAM - this.builder.team().length - this.builder.pending().length),
  );
  private readonly present = computed(
    () => new Set(this.mons().filter((m) => this.builder.holds(toExport(m))).map((m) => m.uid)),
  );
  /** Ticked, still wanted and within the free places. */
  protected readonly picked = computed(() =>
    this.mons()
      .filter((m) => this.selected().has(m.uid) && !this.present().has(m.uid))
      .slice(0, this.free()),
  );

  protected readonly rows = computed(() => {
    const picked = new Set(this.picked().map((m) => m.uid));
    const full = picked.size >= this.free();
    const locked = !this.ready() || this.busy();
    return this.mons().map((m) => {
      const there = this.ready() && this.present().has(m.uid);
      const checked = picked.has(m.uid);
      return { ...this.describe(m), there, checked, disabled: locked || there || (full && !checked) };
    });
  });

  protected readonly status = computed(() => {
    if (!this.ready()) return this.i18n.t('Loading…');
    const lines: string[] = [];
    const result = this.result();
    if (result) {
      lines.push(this.i18n.t('{0} Pokémon copied.', [result.added]));
      if (result.waiting) lines.push(this.i18n.plural(result.waiting, '{0} will load once you are online.', '{0} of them will load once you are online.'));
      if (result.duplicates) lines.push(this.i18n.t('{0} already there.', [result.duplicates]));
      if (result.noRoom) lines.push(this.i18n.plural(result.noRoom, '{0} did not fit.', '{0} of them did not fit.'));
    }
    lines.push(
      this.free()
        ? this.i18n.plural(this.free(), '{0} free place in the Team Builder', '{0} free places in the Team Builder')
        : this.i18n.t('Your Team Builder is full. Remove someone there first — nothing is overwritten.'),
    );
    return lines.join(' · ');
  });

  constructor() {
    afterNextRender(() => this.title().nativeElement.focus());
    void this.builder.ready.then(() => {
      // the party is ticked to begin with, as far as it fits
      const party = this.svc.party().filter((m) => !this.present().has(m.uid));
      this.selected.set(new Set(party.slice(0, this.free()).map((m) => m.uid)));
      this.ready.set(true);
    });
  }

  back(): void {
    this.closed.emit();
  }

  /** The menu's own Escape handling skips form fields, and these are checkboxes. */
  protected onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || !(e.key === 'Escape' || e.key.toLowerCase() === 'x')) return;
    e.preventDefault();
    e.stopPropagation();
    this.back();
  }

  protected toggle(uid: string): void {
    const next = new Set(this.picked().map((m) => m.uid));
    if (!next.delete(uid)) next.add(uid);
    this.selected.set(next);
  }

  protected async copy(): Promise<void> {
    const picks = this.picked();
    if (this.busy() || !picks.length) return;
    this.busy.set(true);
    try {
      // nature, ability and moves are filled in first, so the copy is the Pokémon as it battles
      const full = await Promise.all(picks.map(async (m) => (await this.individuals.ensure(m.uid)) ?? m));
      const result = await this.builder.addStored(full.map(toExport));
      this.selected.set(new Set());
      this.result.set(result);
      this.copied.set(true);
      // Copy is disabled now and would drop the focus
      afterNextRender(() => this.title().nativeElement.focus(), { injector: this.injector });
    } finally {
      this.busy.set(false);
    }
  }

  protected openBuilder(): void {
    this.svc.persist();
    void this.router.navigate(['/team-builder']);
  }

  private describe(m: PartyMon) {
    const species = this.names.name(m.species);
    return {
      uid: m.uid,
      name: m.nickname ? titleCase(m.nickname) : species,
      level: m.level,
      nature: m.nature ?? '',
      ability: m.ability && isAbilityId(m.ability) ? abilityById(m.ability)!.name : '',
      moves: (m.moves ?? []).map((move) => this.names.move(move)).join(', '),
      sprite: `${SPRITE_BASE}/pokemon/${m.shiny ? 'shiny/' : ''}${m.dexId}.png`,
    };
  }
}
