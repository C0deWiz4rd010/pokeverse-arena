import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { RpgService } from '../rpg.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INPUT_HUB, type InputPress } from '../overworld/input-hub';

const REDUCED =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Character keys that ship a Ninja Adventure faceset in public/rpg/facesets. */
const FACE_KEYS = new Set(['boy', 'girl', 'prof', 'nurse', 'clerk', 'leader', 'oldman']);

/** Classic dialogue box with a typewriter reveal and choice options. */
@Component({
    imports: [TranslatePipe],
selector: 'pv-dialogue-box',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (svc.dialogue(); as d) {
      <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
      <div class="dbox" [class.with-face]="!!faceUrl()" (click)="onAdvance()">  <!-- keyboard advance (Z/Enter/Space) comes from the input hub; screen readers get the full line from the shell -->
        @if (faceUrl(); as f) {
          <span class="face" aria-hidden="true"><img decoding="async" [src]="f" alt="" /></span>
        }
        @if (d.speaker) { <span class="speaker">{{ d.speaker | t }}</span> }
        <p class="text" aria-hidden="true">{{ shown() }}<span class="caret" [class.show]="!revealed()">▌</span></p>

        @if (d.choices && revealed()) {
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events -->
          <div class="choices" role="group" (click)="$event.stopPropagation()">
            @for (c of d.choices; track $index; let i = $index) {
              <button type="button" (click)="choose(i)">{{ c | t }}</button>
            }
          </div>
        } @else if (revealed()) {
          <span class="next" aria-hidden="true">▾</span>
        }
      </div>
    }
  `,
  styleUrl: './dialogue-box.scss',
})
export class DialogueBoxComponent implements OnDestroy {
  protected readonly svc = inject(RpgService);
  private readonly unregister: () => void;
  protected readonly shown = signal('');
  protected readonly revealed = signal(false);
  private timer: ReturnType<typeof setInterval> | null = null;
  private full = '';

  protected readonly hasChoices = computed(() => !!this.svc.dialogue()?.choices?.length);

  /** Faceset portrait URL for known character keys (hidden for anything else). */
  protected readonly faceUrl = computed(() => {
    const key = this.svc.dialogue()?.portrait;
    return key && FACE_KEYS.has(key) ? `rpg/facesets/nj-face-${key}.png` : null;
  });

  constructor() {
    this.unregister = inject(INPUT_HUB).push({
      level: 'dialogue',
      active: () => !!this.svc.dialogue(),
      press: (p) => this.onPress(p),
    });
    effect(() => {
      const d = this.svc.dialogue();
      this.stop();
      this.full = d?.text ?? '';
      // the speaker label already names them — drop a redundant "Name: " prefix
      if (d?.speaker && this.full.startsWith(`${d.speaker}: `)) {
        this.full = this.full.slice(d.speaker.length + 2);
      }
      if (!d) {
        this.shown.set('');
        this.revealed.set(false);
        return;
      }
      if (REDUCED) {
        this.shown.set(this.full);
        this.revealed.set(true);
        return;
      }
      this.shown.set('');
      this.revealed.set(false);
      let i = 0;
      this.timer = setInterval(() => {
        i++;
        this.shown.set(this.full.slice(0, i));
        if (i >= this.full.length) {
          this.revealed.set(true);
          this.stop();
        }
      }, 18);
    });
  }

  ngOnDestroy(): void {
    this.unregister();
    this.stop();
  }

  /** Number keys pick a choice; confirm reveals the line, then moves on. */
  private onPress(p: InputPress): boolean {
    if (this.hasChoices() && this.revealed()) {
      const n = Number(p.key);
      const len = this.svc.dialogue()?.choices?.length ?? 0;
      if (!(n >= 1 && n <= len)) return false;
      if (!p.repeat) this.choose(n - 1);
      return true;
    }
    if (p.action !== 'confirm') return false;
    // used up even when held, so it never reaches the overworld and reopens the conversation
    if (!p.repeat) this.onAdvance();
    return true;
  }

  protected onAdvance(): void {
    if (this.hasChoices()) return;
    if (!this.revealed()) {
      this.shown.set(this.full);
      this.revealed.set(true);
      this.stop();
      return;
    }
    this.svc.advance();
  }

  protected choose(i: number): void {
    this.svc.choose(i);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
