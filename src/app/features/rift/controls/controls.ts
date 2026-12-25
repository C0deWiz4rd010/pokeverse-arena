import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { SpeciesNamesService } from '../../../core/api/species-names';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { typeColorVar } from '../../../core/ui/format';
import { IconComponent } from '../../../core/ui/icon/icon';
import type { ButtonView } from './hud-state';
import { keyOf, type ButtonInfo } from './labels';
import type { RiftInput } from './rift-input';

/**
 * The floating stick and the five round buttons. They are there for everybody: with keys or a
 * gamepad they show what is ready and which key it is. Only pointers use them, so the Tab key
 * passes them by.
 */
@Component({
  selector: 'pv-rift-controls',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, TranslatePipe],
  templateUrl: './controls.html',
  styleUrl: './controls.scss',
  host: {
    '[class.swap]': 'swap()',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'release($event)',
    '(pointercancel)': 'release($event)',
    '(lostpointercapture)': 'release($event)',
    '(window:resize)': 'onResize()',
  },
})
export class RiftControlsComponent {
  readonly input = input.required<RiftInput>();
  readonly buttons = input.required<readonly ButtonInfo[]>();
  readonly views = input<readonly ButtonView[]>([]);
  /** Stick on the right, buttons on the left. */
  readonly swap = input(false);

  private readonly i18n = inject(I18nService);
  private readonly names = inject(SpeciesNamesService);
  private upright = window.innerHeight > window.innerWidth;

  protected readonly stick = computed(() => this.input().touch.stick());
  protected readonly list = computed(() => {
    const mode = this.input().mode();
    const held = this.input().touch.buttons();
    return this.buttons().map((button) => ({
      ...button,
      color: button.type ? typeColorVar(button.type) : null,
      name: button.move
        ? this.i18n.t('Attack {0}: {1}', [button.id, this.names.move(button.move)])
        : this.i18n.t('Dodge'),
      key: keyOf(mode, button.id, this.i18n.t('Space')),
      held: (held & (1 << button.id)) !== 0,
      view: this.views()[button.id] ?? { left: 0, seconds: 0 },
    }));
  });

  protected grab(event: PointerEvent): void {
    const zone = event.currentTarget as HTMLElement;
    if (!this.begins(event, zone)) return;
    this.input().touch.grab(
      event.pointerId,
      event.clientX,
      event.clientY,
      zone.getBoundingClientRect(),
    );
  }

  protected press(event: PointerEvent, button: number): void {
    if (!this.begins(event, event.currentTarget as HTMLElement)) return;
    this.input().touch.press(event.pointerId, button);
  }

  protected move(event: PointerEvent): void {
    if (isGone(event)) this.release(event);
    else this.input().touch.move(event.pointerId, event.clientX, event.clientY);
  }

  protected release(event: PointerEvent): void {
    this.input().touch.release(event.pointerId);
  }

  /** Turned over: every finger lies somewhere else now, whether the browser says so or not. */
  protected onResize(): void {
    const upright = window.innerHeight > window.innerWidth;
    if (upright !== this.upright) this.input().touch.reset();
    this.upright = upright;
  }

  /** Whether this pointer may hold a control; from then on it belongs to it, wherever it goes. */
  private begins(event: PointerEvent, control: HTMLElement): boolean {
    if (event.button !== 0) return false;
    const { mode, touch } = this.input();
    if (event.pointerType !== 'mouse') mode.set('touch');
    // The first finger on the screen: whatever was held before has been lost on the way.
    if (event.isPrimary && event.pointerType === 'touch') touch.reset();
    try {
      control.setPointerCapture(event.pointerId);
    } catch {
      // Already lifted again: the browser has nothing to hold on to, and `pointerup` follows.
    }
    return true;
  }
}

/** The mouse was let go where the page could not see it, or has left the window. */
function isGone({ pointerType, buttons, clientX, clientY }: PointerEvent): boolean {
  if (pointerType !== 'mouse') return false;
  const { innerWidth, innerHeight } = window;
  return (
    buttons === 0 || clientX < 0 || clientY < 0 || clientX >= innerWidth || clientY >= innerHeight
  );
}
