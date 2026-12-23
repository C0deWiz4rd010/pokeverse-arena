import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { SpeciesNamePipe, SpeciesNamesService } from '../../core/api/species-names';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { RadioGroupDirective } from '../../core/ui/radio-group/radio-group';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { spriteUrl } from '../../core/utils/dex';
import { MAX_NAME } from '../../game/duel/setup';
import type { SideIndex } from '../../game/engine';
import {
  importErrorKey,
  noteSentence,
  type ImportNote,
  type NoteKind,
  type Sentence,
} from '../../game/team/team-import';
import type { TeamSet } from '../../game/team/team-set';
import { rateTeam } from '../../game/team/team-rating';
import type { PlayerSetup, TeamSource } from './duel-save';
import { DuelTeamsService, type Look } from './duel-teams.service';

/** One place of a team as the setup shows it. */
export interface LineupMember {
  readonly set: TeamSet;
  readonly look: Look;
  /** Drawn at random, not chosen by the player. */
  readonly drawn: boolean;
}

const SOURCES: readonly { readonly id: TeamSource; readonly label: string }[] = [
  { id: 'random', label: 'Random team' },
  { id: 'mine', label: 'My team' },
  { id: 'friend', label: 'Paste a team' },
];

/**
 * Notes about who is in the team. The others name moves and abilities, which the other player,
 * looking at the same screen, must not read.
 */
const OPEN_NOTES: ReadonlySet<NoteKind> = new Set([
  'unknown-species',
  'form-replaced',
  'too-many-members',
]);

const MAX_TEXT = 6000;

/** One player's half of the setup: name, where the team comes from and who fights. */
@Component({
  selector: 'pv-duel-player',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SpeciesNamePipe, RouterLink, RadioGroupDirective, TypeBadgeComponent],
  templateUrl: './duel-player.html',
  styleUrl: './duel-player.scss',
})
export class DuelPlayerComponent {
  readonly side = input.required<SideIndex>();
  readonly player = input.required<PlayerSetup>();
  /** The whole team the player chose from; empty for a random one. */
  readonly roster = input.required<readonly TeamSet[]>();
  /** Positions in {@link roster} that fight, lead first. */
  readonly picks = input.required<readonly number[]>();
  readonly lineup = input.required<readonly LineupMember[]>();
  readonly size = input.required<number>();

  readonly changed = output<Partial<PlayerSetup>>();

  private readonly teams = inject(DuelTeamsService);
  private readonly species = inject(SpeciesNamesService);

  protected readonly sources = SOURCES;
  protected readonly maxName = MAX_NAME;
  protected readonly maxText = MAX_TEXT;
  protected readonly spriteUrl = spriteUrl;

  protected readonly text = signal('');
  protected readonly reading = signal(false);
  protected readonly loaded = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly notes = signal<readonly Sentence[]>([]);
  protected readonly leftOut = signal(false);

  /** From the types alone: a rating of the moves would tell something about them. */
  protected readonly grade = computed(() => {
    const team = this.lineup();
    return team.length
      ? rateTeam(team.map((m) => ({ name: '', types: m.look.types }))).grade
      : null;
  });
  protected readonly choosing = computed(() =>
    this.roster().map((set, index) => ({
      index,
      place: this.picks().indexOf(index) + 1,
      name: this.nameOf(set),
      id: set.id,
    })),
  );

  protected nameOf(set: TeamSet): string {
    return set.nickname || this.species.name(this.teams.look(set.id).slug) || `#${set.id}`;
  }

  protected toggle(index: number): void {
    const picks = this.picks();
    if (picks.includes(index)) this.changed.emit({ picks: picks.filter((i) => i !== index) });
    else if (picks.length < this.size()) this.changed.emit({ picks: [...picks, index] });
  }

  protected async load(): Promise<void> {
    const text = this.text().trim();
    if (!text || this.reading()) return;
    this.reading.set(true);
    this.loaded.set(false);
    this.notes.set([]);
    this.leftOut.set(false);
    const result = await this.teams.read(text.slice(0, MAX_TEXT));
    this.reading.set(false);
    if (!result.ok) {
      this.error.set(
        result.error === 'offline'
          ? 'The team lists could not be loaded. Check your connection and try again.'
          : importErrorKey(result.error),
      );
      return;
    }
    this.error.set(null);
    // The text lists every move: it must not stay on a screen both players look at.
    this.text.set('');
    this.loaded.set(true);
    const open = result.notes.filter((n) => OPEN_NOTES.has(n.kind));
    this.notes.set(open.map((n) => this.sentence(n, result.team)));
    this.leftOut.set(open.length < result.notes.length);
    this.changed.emit({ friend: result.team, picks: null });
  }

  private sentence(note: ImportNote, team: readonly TeamSet[]): Sentence {
    const member = team[note.member];
    return noteSentence(note, member ? this.nameOf(member) : '');
  }
}
