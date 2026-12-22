import { ChangeDetectionStrategy, Component, ElementRef, DestroyRef, Injector, computed, inject, signal, viewChild, afterNextRender } from '@angular/core';
import { RpgService } from '../rpg.service';
import { StatusBadgeComponent } from '../../../core/ui/status-badge/status-badge';
import { titleCase } from '../../../core/ui/format';
import { ITEMS } from '../../../game/rpg/items-catalog';
import { xpProgress } from '../../../game/rpg/xp';
import { questLog, questProgress } from '../../../game/rpg/quests';
import { activeBoons } from '../../../game/rpg/boons';
import { SPRITE_BASE } from '../../../core/api/pokeapi-endpoints';
import { itemName } from '../../../game/engine';
import type { ItemId } from '../../../game/rpg/rpg-types';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { INPUT_HUB } from '../overworld/input-hub';
import { PLAYER_LOOKS } from '../../../game/rpg/cast';
import { PRESET_LOOKS } from '../../../game/rpg/trainer/cast-looks';
import type { TrainerLook } from '../../../game/rpg/trainer/look';
import { sameLook } from '../../../game/rpg/trainer/look-codec';
import { FaceComponent } from './face';
import { LookEditorComponent } from './look-editor';
import { LocaleNumberPipe } from '../../../core/i18n/i18n.pipes';
import { SpeciesNamesService } from '../../../core/api/species-names';

type Tab = 'party' | 'bag' | 'quests' | 'dex' | 'box';
const TABS: readonly Tab[] = ['party', 'bag', 'quests', 'box', 'dex'];

/** Overworld pause menu: party overview, field bag, save / quit. */
@Component({
  selector: 'pv-field-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LocaleNumberPipe, StatusBadgeComponent, FaceComponent, LookEditorComponent],
  templateUrl: './field-menu.html',
  styleUrl: './field-menu.scss',
})
export class FieldMenuComponent {
  protected readonly svc = inject(RpgService);
  private readonly names = inject(SpeciesNamesService);

  /** Nickname as typed, else the species name in the UI language. */
  private label(m: { readonly nickname?: string; readonly species: string }): string {
    return m.nickname ? titleCase(m.nickname) : this.names.name(m.species);
  }
  protected readonly tab = signal<Tab>('party');
  private readonly firstTab = viewChild<ElementRef<HTMLButtonElement>>('firstTab');

  /** Open look editor: what the player wore before, for Cancel. */
  protected readonly editing = signal<{ readonly appearance: string; readonly look: TrainerLook | undefined } | null>(null);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  protected editLook(): void {
    this.editing.set({ appearance: this.svc.appearance(), look: this.svc.game()?.look });
    this.focusLater('pv-look-editor [role="tab"]');
  }

  /** Every choice shows at once; a preset is stored as that preset, not as a copy of it. */
  protected wear(look: TrainerLook): void {
    const preset = PLAYER_LOOKS.find((key) => sameLook(look, PRESET_LOOKS[key]));
    if (preset) this.svc.setAppearance(preset);
    else this.svc.setLook(look);
  }

  protected keepLook(): void {
    this.editing.set(null);
    this.focusLater('.fm-look-edit');
  }

  protected cancelLook(): void {
    const before = this.editing();
    if (!before) return;
    this.svc.setAppearance(before.appearance);
    this.svc.setLook(before.look);
    this.keepLook();
  }

  private focusLater(selector: string): void {
    afterNextRender(() => this.host.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }

  constructor() {
    // Move focus into the menu when it opens so keyboard/AT users land inside.
    afterNextRender(() => this.firstTab()?.nativeElement.focus());
    // Escape / X closes the menu again — mirrors the key that opened it.
    inject(DestroyRef).onDestroy(
      inject(INPUT_HUB).push({
        level: 'menu',
        press: ({ action, repeat }) => {
          if (action !== 'cancel' && action !== 'menu') return false;
          if (repeat) return true;
          // Escape leaves the look editor first, taking the changes back
          if (this.editing()) this.cancelLook();
          else this.svc.closeMenu();
          return true;
        },
      }),
    );
  }

  /** Arrow keys / Home / End move between tabs, as in any tab list. */
  protected onTabKey(e: KeyboardEvent): void {
    const i = TABS.indexOf(this.tab());
    const next =
      e.key === 'ArrowRight' ? (i + 1) % TABS.length
      : e.key === 'ArrowLeft' ? (i + TABS.length - 1) % TABS.length
      : e.key === 'Home' ? 0
      : e.key === 'End' ? TABS.length - 1
      : -1;
    if (next < 0) return;
    e.preventDefault();
    this.tab.set(TABS[next]!);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
  }

  /** When using a bag item, the item awaiting a party target. */
  protected readonly pendingItem = signal<ItemId | null>(null);
  /** Inline rename: the uid being edited + its draft text. */
  protected readonly renameUid = signal<string | null>(null);
  protected readonly renameDraft = signal('');

  protected readonly partyView = computed(() =>
    this.svc.party().map((m, i) => ({
      i,
      uid: m.uid,
      name: (m.shiny ? '✨' : '') + this.label(m),
      plain: this.label(m),
      level: m.level,
      hp: m.currentHp,
      maxHp: m.maxHp,
      hpPct: Math.round((m.currentHp / m.maxHp) * 100),
      status: m.status,
      xpPct: xpProgress(m.xp, m.level).pct,
      xpLeft: xpProgress(m.xp, m.level).span - xpProgress(m.xp, m.level).into,
      sprite: `${SPRITE_BASE}/pokemon/${m.shiny ? 'shiny/' : ''}${m.dexId}.png`,
      fainted: m.currentHp <= 0,
      held: m.heldItem ? itemName(m.heldItem) : null,
    })),
  );

  /** Passive perks unlocked by the held badges (Dex tab). */
  protected readonly boons = computed(() => activeBoons(this.svc.badges()));

  /** Nuzlocke memorial — the fallen, grayed out in the Dex tab. */
  protected readonly fallenView = computed(() =>
    this.svc.fallen().map((f) => ({
      name: this.label(f),
      level: f.level,
      sprite: `${SPRITE_BASE}/pokemon/${f.dexId}.png`,
    })),
  );

  protected readonly boxView = computed(() =>
    this.svc.box().map((m, i) => ({
      i,
      name: (m.shiny ? '✨' : '') + this.label(m),
      level: m.level,
      sprite: m.shiny ? `${SPRITE_BASE}/pokemon/shiny/${m.dexId}.png` : `${SPRITE_BASE}/pokemon/${m.dexId}.png`,
    })),
  );

  protected readonly bagView = computed(() => {
    const bag = this.svc.bag();
    return (Object.keys(bag) as ItemId[])
      .filter((id) => (bag[id] ?? 0) > 0)
      .map((id) => ({ id, name: ITEMS[id].name, desc: ITEMS[id].desc, count: bag[id] ?? 0, field: ITEMS[id].usableOnField }));
  });

  /** Quest checklist + progress derived live from the save. */
  protected readonly questView = computed(() => {
    const g = this.svc.game();
    if (!g) return { entries: [], done: 0, total: 0 };
    return { entries: questLog(g), ...questProgress(g) };
  });

  protected readonly dexView = computed(() => {
    const g = this.svc.game();
    const caught = [...(g?.caught ?? [])].sort((a, b) => a - b);
    return {
      seen: g?.seen.length ?? 0,
      caught: caught.length,
      badges: g?.badges ?? [],
      mons: caught.map((id) => ({ id, sprite: `${SPRITE_BASE}/pokemon/${id}.png` })),
    };
  });

  protected pickItem(id: ItemId): void {
    if (!ITEMS[id].usableOnField) {
      this.svc.showToast('You can only use that in battle.');
      return;
    }
    // Field-wide items (Repel) apply immediately — no party target needed.
    if (ITEMS[id].repel) {
      this.svc.showToast(this.svc.useFieldItem(id, -1));
      return;
    }
    this.pendingItem.set(id);
    this.tab.set('party');
  }

  protected onPartyClick(index: number): void {
    const item = this.pendingItem();
    if (!item) return;
    const msg = this.svc.useFieldItem(item, index);
    this.svc.showToast(msg);
    this.pendingItem.set(null);
  }

  protected cancelItem(): void {
    this.pendingItem.set(null);
  }

  /** The draft as prefilled; saving it unchanged must not turn a translated species name into a nickname. */
  private renameFrom = '';
  protected startRename(uid: string, current: string): void {
    this.renameFrom = current;
    this.renameUid.set(uid);
    this.renameDraft.set(current);
  }
  protected onRenameInput(e: Event): void {
    this.renameDraft.set((e.target as HTMLInputElement).value);
  }
  protected saveRename(): void {
    const uid = this.renameUid();
    if (uid && this.renameDraft() !== this.renameFrom) this.svc.rename(uid, this.renameDraft());
    this.renameUid.set(null);
  }
  protected cancelRename(): void {
    this.renameUid.set(null);
  }

  protected save(): void {
    this.svc.persist();
    this.svc.showToast('Adventure saved.');
  }
}
