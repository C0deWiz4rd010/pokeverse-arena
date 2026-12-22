import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MoveNamePipe, SpeciesNamesService } from '../../../core/api/species-names';
import { LocaleNumberPipe } from '../../../core/i18n/i18n.pipes';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { titleCase } from '../../../core/ui/format';
import { REMINDER_FEE, MOVE_SLOTS, canReplace } from '../../../game/rpg/learning';
import { RpgService } from '../rpg.service';
import { IndividualService, type MoveInfo } from '../state/individual.service';
import { MoveCardComponent } from './move-card';

/** The Pokémon Center's move tutor: bring back a level-up move for a fee, or reorder the four. */
@Component({
  selector: 'pv-move-reminder',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LocaleNumberPipe, MoveNamePipe, MoveCardComponent],
  template: `
    <section class="rem" aria-labelledby="rem-title">
      <div class="row">
        <h2 class="title" id="rem-title">{{ 'Move reminder' | t }}</h2>
        <span class="money">{{ svc.money() | pvNumber }} ₽</span>
      </div>
      @if (picked(); as m) {
        <p class="sub" role="status">{{ said() | t: saidParams() }}</p>
        @if (teaching(); as t) {
          <p>{{ 'Which move should {0} forget for {1}?' | t: [nameOf(m), (t.slug | pvMove)] }}</p>
          <pv-move-card [slug]="t.slug" [info]="t" />
          <ul class="moves">
            @for (slug of m.moves ?? []; track slug; let i = $index) {
              <li>
                <pv-move-card [slug]="slug" [info]="known()[i]" />
                <button type="button" class="btn-s forget" [disabled]="!allowed(i)" (click)="learn(t, i)">{{ 'Forget {0}' | t: [(slug | pvMove)] }}</button>
              </li>
            }
          </ul>
          <div class="row end"><button type="button" class="btn-s" data-pad-back (click)="back()">{{ '‹ Back' | t }}</button></div>
        } @else {
          <h3 class="label">{{ 'Order of {0}’s moves' | t: [nameOf(m)] }}</h3>
          <ol class="order">
            @for (slug of m.moves ?? []; track slug; let i = $index; let last = $last) {
              <li>
                <span>{{ slug | pvMove }}</span>
                <button type="button" class="btn-s up" [disabled]="i === 0" [attr.aria-label]="'Move {0} up' | t: [(slug | pvMove)]" (click)="svcMoves.reorder(m.uid, i, i - 1)">↑</button>
                <button type="button" class="btn-s down" [disabled]="last" [attr.aria-label]="'Move {0} down' | t: [(slug | pvMove)]" (click)="svcMoves.reorder(m.uid, i, i + 1)">↓</button>
              </li>
            } @empty {
              <li class="sub">{{ 'Moves appear once their data has loaded (online).' | t }}</li>
            }
          </ol>
          <h3 class="label">{{ 'Remember a move ({0} ₽)' | t: [(fee | pvNumber)] }}</h3>
          @if (offers(); as list) {
            <ul class="moves">
              @for (o of list; track o.slug) {
                <li>
                  <pv-move-card [slug]="o.slug" [info]="o" />
                  <button type="button" class="btn-s teach" [disabled]="svc.money() < fee || !m.moves" (click)="choose(o)">{{ 'Teach {0}' | t: [(o.slug | pvMove)] }}</button>
                </li>
              } @empty {
                <li class="sub">{{ 'There is nothing to remember right now.' | t }}</li>
              }
            </ul>
          } @else {
            <p class="sub">{{ (offline() ? 'Moves appear once their data has loaded (online).' : 'Loading…') | t }}</p>
          }
          <div class="row end"><button type="button" class="btn-s" data-pad-back (click)="back()">{{ '‹ Back' | t }}</button></div>
        }
      } @else {
        <p class="sub">{{ 'Whose moves shall we look at?' | t }}</p>
        <ul class="moves">
          @for (m of svc.party(); track m.uid) {
            <li><button type="button" class="btn-s who" (click)="pick(m.uid)">{{ '{0} · Lv{1}' | t: [nameOf(m), m.level] }}</button></li>
          }
        </ul>
        <div class="row end"><button type="button" class="btn-s" data-pad-back (click)="closed.emit()">{{ 'Close' | t }}</button></div>
      }
    </section>
  `,
  styleUrl: './individual.scss',
  styles: `
    .rem { display: grid; gap: 0.6rem; min-width: 0; }
    .money { margin-left: auto; font-weight: 800; color: var(--accent-3); }
    .label { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent-3); }
    .moves li { display: grid; gap: 0.3rem; grid-template-rows: 1fr auto; }
    .who { width: 100%; }
    .order { display: grid; gap: 0.3rem; }
    .order li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.3rem; align-items: center; }
  `,
})
export class MoveReminderComponent {
  protected readonly svc = inject(RpgService);
  protected readonly svcMoves = inject(IndividualService);
  private readonly names = inject(SpeciesNamesService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  readonly closed = output<void>();

  protected readonly fee = REMINDER_FEE;
  private readonly uid = signal<string | null>(null);
  protected readonly picked = computed(() => (this.uid() ? this.svcMoves.find(this.uid()!) : undefined));
  protected readonly offers = signal<readonly MoveInfo[] | null>(null);
  protected readonly offline = signal(false);
  protected readonly known = signal<readonly (MoveInfo | null)[]>([]);
  /** The move waiting for the one it replaces. */
  protected readonly teaching = signal<MoveInfo | null>(null);
  protected readonly said = signal('');
  protected readonly saidParams = signal<string[]>([]);
  private readonly moveKey = computed(() => `${this.uid()}|${this.picked()?.moves?.join()}`);

  constructor() {
    effect(() => {
      this.moveKey();
      untracked(() => void this.load());
    });
    afterNextRender(() => this.focusFirst(), { injector: this.injector });
  }

  protected nameOf(m: { readonly nickname?: string; readonly species: string }): string {
    return m.nickname ? titleCase(m.nickname) : this.names.name(m.species);
  }

  protected async pick(uid: string): Promise<void> {
    this.said.set('');
    this.offers.set(null);
    this.offline.set(false);
    this.uid.set(uid);
    await this.svcMoves.ensure(uid);
    this.focusFirst();
  }

  private async load(): Promise<void> {
    const mon = this.picked();
    if (!mon) return;
    const key = this.moveKey();
    const [offers, known] = await Promise.all([
      this.svcMoves.reminderMoves(mon),
      Promise.all((mon.moves ?? []).map((s) => this.svcMoves.moveInfo(s))),
    ]);
    if (key !== this.moveKey()) return;
    this.known.set(known);
    this.offers.set(offers);
    this.offline.set(!offers);
  }

  protected choose(offer: MoveInfo): void {
    if ((this.picked()?.moves?.length ?? MOVE_SLOTS) < MOVE_SLOTS) this.learn(offer);
    else {
      this.teaching.set(offer);
      this.focusFirst();
    }
  }

  protected allowed(slot: number): boolean {
    const next = this.teaching();
    const moves = this.known().map((k) => k?.move);
    return !!next && this.svc.money() >= this.fee && !moves.some((m) => !m) && canReplace(moves as MoveInfo['move'][], slot, next.move);
  }

  protected learn(offer: MoveInfo, slot?: number): void {
    const mon = this.picked();
    if (!mon) return;
    const known = this.known().flatMap((k) => (k ? [k.move] : []));
    if (!this.svcMoves.remember(mon.uid, offer, known, slot)) return;
    this.teaching.set(null);
    this.saidParams.set([this.nameOf(mon), this.names.move(offer.slug)]);
    this.said.set('{0} learned {1}!');
    this.focusFirst();
  }

  /** One step back: from the replacement choice, then the Pokémon, then out. */
  back(): void {
    if (this.teaching()) this.teaching.set(null);
    else if (this.uid()) this.uid.set(null);
    else this.closed.emit();
    this.focusFirst();
  }

  private focusFirst(): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>('button:not([disabled])')?.focus(), { injector: this.injector });
  }
}
