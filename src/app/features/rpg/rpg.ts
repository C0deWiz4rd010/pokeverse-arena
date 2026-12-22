import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { RpgService } from './rpg.service';
import { OverworldComponent } from './overworld/overworld';
import { PixiOverworldComponent } from './overworld/pixi-overworld';
import { RpgBattleComponent } from './battle/rpg-battle';
import { FieldMenuComponent } from './ui/field-menu';
import { ShopComponent } from './ui/shop';
import { DialogueBoxComponent } from './ui/dialogue-box';
import { StarterComponent } from './ui/starter';
import { EvolutionComponent } from './ui/evolution';
import { IconComponent } from '../../core/ui/icon/icon';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { GamepadPoller, RpgPadHub, type PadState } from './overworld/gamepad';
import { drivePadLayer } from './ui/pad-navigation';

/**
 * Classic RPG mode shell. Shows a title screen (New Adventure / Continue) and
 * mounts the overworld while playing. Battle and menu phases hook in later.
 */
@Component({
  selector: 'pv-rpg',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, 
    OverworldComponent,
    PixiOverworldComponent,
    RpgBattleComponent,
    FieldMenuComponent,
    ShopComponent,
    DialogueBoxComponent,
    StarterComponent,
    EvolutionComponent,
    IconComponent,
  ],
  templateUrl: './rpg.html',
  styleUrl: './rpg.scss',
  providers: [RpgPadHub],
})
export class RpgComponent {
  protected readonly svc = inject(RpgService);
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly overlays = inject(OverlayService);
  private readonly padHub = inject(RpgPadHub);
  private readonly pad = new GamepadPoller((s) => this.routePad(s));

  /** The whole current line, announced once (the box itself types it out letter by letter). */
  protected readonly announcement = computed(() => {
    const d = this.svc.dialogue();
    if (!d) return '';
    if (!d.speaker || d.text.startsWith(`${d.speaker}: `)) return d.text;
    return `${d.speaker}: ${d.text}`;
  });

  constructor() {
    this.pad.start();
    inject(DestroyRef).onDestroy(() => this.pad.stop());
  }

  /** The overworld walks with the pad; every other layer is focus-driven. */
  private routePad(state: PadState | null): void {
    const phase = this.svc.phase();
    const blocked = this.overlays.anyOpen();
    const walking = phase === 'overworld' && !blocked;
    this.padHub.sink?.applyPad(walking ? state : null);
    if (state && !walking && !blocked) {
      drivePadLayer(this.root.nativeElement, phase, state, () => this.svc.closeMenu());
    }
  }

  /** Slot whose Delete is armed (second tap wipes; anything else disarms). */
  protected readonly deleteArm = signal<number | null>(null);

  protected onDelete(slot: 1 | 2 | 3): void {
    if (this.deleteArm() === slot) {
      this.svc.deleteSlot(slot);
      this.deleteArm.set(null);
    } else {
      this.deleteArm.set(slot);
      setTimeout(() => this.deleteArm.update((v) => (v === slot ? null : v)), 3000);
    }
  }

  /** Use the canvas fallback when motion is reduced, WebGL is missing or the Pixi scene failed. */
  protected readonly useCanvas = signal(((): boolean => {
    try {
      if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') ?? c.getContext('webgl');
      // browsers cap live contexts (~16); hand the probe's one straight back
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      return !gl;
    } catch {
      return true;
    }
  })());
}
