import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { RpgService, playerLook, type RpgPhase } from './rpg.service';
import { OverworldComponent } from './overworld/overworld';
import { PixiOverworldComponent } from './overworld/pixi-overworld';
import { RpgBattleComponent } from './battle/rpg-battle';
import { FieldMenuComponent } from './ui/field-menu';
import { ShopComponent } from './ui/shop';
import { CampPanelComponent } from './ui/camp-panel';
import { GardenPanelComponent } from './ui/garden-panel';
import { BoardPanelComponent } from './ui/board-panel';
import { DialogueBoxComponent } from './ui/dialogue-box';
import { StarterComponent } from './ui/starter';
import { EvolutionComponent } from './ui/evolution';
import { IconComponent } from '../../core/ui/icon/icon';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { OverlayService } from '../../core/ui/modal/overlay.service';
import { GamepadPoller, type PadState } from '../../core/input/gamepad';
import { INPUT_HUB } from '../../core/input/input-hub';
import { MusicService } from '../../core/audio/music.service';
import { trackFor } from '../../game/rpg/soundtrack';
import { drivePadLayer } from './ui/pad-navigation';
import { NewAdventureComponent, type NewTrainer } from './ui/new-adventure';
import { TitleSceneComponent } from './ui/title-scene';
import { FaceComponent } from './ui/face';
import { WorldMapComponent } from './ui/world-map';
import { peekSlot } from './ui/identity';
import { SaveService } from '../../core/storage/save.service';
import { SPRITE_BASE } from '../../core/api/pokeapi-endpoints';
import { questProgress } from '../../game/rpg/quests';

/** Screens that take the overworld's place (it stays mounted underneath, hidden and paused). */
const COVERING: ReadonlySet<RpgPhase> = new Set(['battle', 'menu', 'shop']);

/**
 * Classic RPG mode shell. Shows a title screen (New Adventure / Continue) and keeps one overworld
 * mounted while playing, so its WebGL scene is built once; leaving to the title destroys it.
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
    CampPanelComponent,
    GardenPanelComponent,
    BoardPanelComponent,
    DialogueBoxComponent,
    StarterComponent,
    EvolutionComponent,
    IconComponent,
    NewAdventureComponent,
    TitleSceneComponent,
    FaceComponent,
    WorldMapComponent,
  ],
  templateUrl: './rpg.html',
  styleUrl: './rpg.scss',
})
export class RpgComponent {
  protected readonly svc = inject(RpgService);
  private readonly root = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly overlays = inject(OverlayService);
  private readonly hub = inject(INPUT_HUB);
  private readonly music = inject(MusicService);
  private readonly storage = inject(SaveService);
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
    // The map's tune; a battle cuts in quickly, the way back is softer.
    effect(() => {
      const battle = this.svc.phase() === 'battle' ? this.svc.battleSetup() : null;
      const track = trackFor({
        title: this.svc.phase() === 'title',
        map: this.svc.map()?.id,
        battle,
        camp: this.svc.panel()?.kind === 'camp',
        mood: this.svc.mood(),
      });
      this.music.play(track, { fadeMs: battle ? 250 : 900 });
    });
    inject(DestroyRef).onDestroy(() => {
      this.pad.stop();
      this.music.play(null);
    });
  }

  /** A battle covers the map only once it can draw itself: until then there is no blank frame. */
  protected readonly battleReady = linkedSignal<boolean, boolean>({
    source: () => this.svc.phase() === 'battle',
    computation: () => false,
  });
  protected readonly covered = computed(() => {
    const phase = this.svc.phase();
    if (phase === 'battle') return this.battleReady() || !this.overworldMounted();
    return COVERING.has(phase);
  });
  /** The map does not run under other screens, nor under the evolution scene. */
  protected readonly paused = computed(() => {
    const phase = this.svc.phase();
    return COVERING.has(phase) || phase === 'evolve' || phase === 'panel' || this.svc.mapOpen();
  });
  /** Built the first time the map is on screen (a resumed battle comes first), dropped at the title. */
  protected readonly overworldMounted = linkedSignal<RpgPhase, boolean>({
    source: () => this.svc.phase(),
    computation: (phase, previous) => phase !== 'title' && (!!previous?.value || !COVERING.has(phase)),
  });
  /** Just back from a battle: the map opens out of the dark instead of snapping in. */
  protected readonly returned = linkedSignal<RpgPhase, boolean>({
    source: () => this.svc.phase(),
    computation: (phase, previous) =>
      previous?.source === 'battle' ? phase !== 'battle' && phase !== 'title' : phase !== 'battle' && !!previous?.value,
  });

  /* ------------------------------------------------------------- title */

  /** The empty slot a new adventure is being set up for. */
  protected readonly creating = signal<{ readonly slot: 1 | 2 | 3; readonly nuzlocke: boolean } | null>(null);
  protected readonly badgeSlots = [0, 1, 2, 3];

  /** What the slot cards show beyond the store's summary: look, party and progress. */
  protected readonly details = computed(() =>
    this.svc.slots().map((s) => {
      const save = s.empty ? null : peekSlot(this.storage, s.slot);
      if (!save) return null;
      return {
        look: playerLook(save),
        party: save.party.map((m) => ({
          uid: m.uid,
          sprite: `${SPRITE_BASE}/pokemon/${m.shiny ? 'shiny/' : ''}${m.dexId}.png`,
        })),
        ...questProgress(save),
      };
    }),
  );
  protected readonly defaultLook = playerLook(null);
  protected readonly hero = computed(() => this.details().find((d) => d)?.look ?? this.defaultLook);

  protected create(slot: 1 | 2 | 3, nuzlocke = false): void {
    this.deleteArm.set(null);
    this.creating.set({ slot, nuzlocke });
  }

  protected start(trainer: NewTrainer): void {
    const c = this.creating();
    if (!c) return;
    this.creating.set(null);
    this.svc.newGame(trainer.name, c.slot, c.nuzlocke);
    this.svc.setAppearance(trainer.look);
    if (trainer.design) this.svc.setLook(trainer.design);
  }

  /** The overworld walks with the pad; every other layer is focus-driven. */
  private routePad(state: PadState | null): void {
    const phase = this.svc.phase();
    const blocked = this.overlays.anyOpen();
    const mapWasOpen = this.svc.mapOpen();
    const walking = this.hub.pad(blocked ? null : state);
    // A camp, garden or board panel is a dialog itself: only another one on top takes the pad away.
    if (phase === 'panel') {
      if (state && this.overlays.depth() <= 1) drivePadLayer(this.root.nativeElement, phase, state, () => this.svc.closeMenu());
      return;
    }
    if (this.svc.mapOpen()) {
      // opened by this very press: the same press must not close it again
      if (!mapWasOpen) return;
      if (state?.selectPressed) this.svc.closeMap();
      else if (state) drivePadLayer(this.root.nativeElement, phase, state, () => this.svc.closeMap());
      return;
    }
    if (state && !walking && !blocked && phase !== 'overworld') {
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
