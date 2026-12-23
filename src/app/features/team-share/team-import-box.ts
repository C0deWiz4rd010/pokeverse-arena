import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { MAX_TEXT } from '../../game/team/team-import';
import { TeamPreviewDialogComponent } from './team-preview-dialog';
import { TeamReader, type ReadTeam } from './team-reader';

/** Six complete Pokémon are far below this; checked before anything is read. */
const MAX_FILE_BYTES = 200_000;

/** Paste a link, a code, Showdown text or JSON, look at it, then decide. */
@Component({
  selector: 'pv-team-import-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, TeamPreviewDialogComponent],
  template: `
    <label for="team-import-text">{{ 'Import a team' | t }}</label>
    <textarea
      id="team-import-text"
      rows="6"
      spellcheck="false"
      autocapitalize="off"
      [attr.maxlength]="maxLength"
      [attr.placeholder]="'Paste a team link, a code, Showdown text or JSON…' | t"
      [attr.aria-describedby]="error() ? 'team-import-error' : null"
      [attr.aria-invalid]="error() ? 'true' : null"
      [value]="text()"
      (input)="setText($event)"
    ></textarea>
    @if (error(); as message) {
      <p class="error" id="team-import-error" role="alert">{{ message | t }}</p>
    }
    <button
      class="btn"
      type="button"
      [attr.aria-disabled]="reading() ? 'true' : null"
      (click)="show()"
    >
      {{ 'Show preview' | t }}
    </button>
    @if (preview(); as read) {
      <pv-team-preview-dialog [read]="read" (closed)="onClosed($event)" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.6rem;
    }
    label {
      font-weight: 700;
    }
    textarea {
      width: 100%;
      padding: 0.6rem;
      border: 1px solid var(--glass-border);
      border-radius: var(--radius-sm);
      background: rgba(0, 0, 0, 0.3);
      color: var(--text);
      font:
        0.82rem ui-monospace,
        monospace;
      resize: vertical;
    }
    .error {
      margin: 0;
      color: #fca5a5;
    }
    .btn {
      justify-self: start;
      min-height: var(--tap);
    }
  `,
})
export class TeamImportBoxComponent {
  /** A chosen file; opens as if its text had been pasted. */
  readonly file = input<File | null>(null);
  /** A team was taken over. */
  readonly imported = output<void>();

  private readonly reader = inject(TeamReader);

  /** One more than the limit, so that a longer text is refused instead of cut without a word. */
  protected readonly maxLength = MAX_TEXT + 1;
  protected readonly text = signal('');
  protected readonly error = signal<string | null>(null);
  protected readonly reading = signal(false);
  protected readonly preview = signal<ReadTeam | null>(null);

  constructor() {
    effect(() => {
      const file = this.file();
      if (file) untracked(() => void this.open(file));
    });
  }

  private async open(file: File): Promise<void> {
    this.text.set('');
    if (file.size > MAX_FILE_BYTES) {
      this.error.set('This file is too big for a team.');
      return;
    }
    try {
      this.text.set(await file.text());
    } catch {
      this.error.set('This file could not be read.');
      return;
    }
    await this.show();
  }

  protected setText(event: Event): void {
    this.text.set((event.target as HTMLTextAreaElement).value);
    this.error.set(null);
  }

  protected async show(): Promise<void> {
    if (this.reading()) return;
    this.reading.set(true);
    this.error.set(null);
    const result = await this.reader.text(this.text());
    this.reading.set(false);
    if (result.ok) this.preview.set(result);
    else this.error.set(result.error);
  }

  protected onClosed(taken: boolean): void {
    this.preview.set(null);
    if (!taken) return;
    this.text.set('');
    this.imported.emit();
  }
}
