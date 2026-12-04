import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { padId, titleCase, typeColorVar } from '../../core/ui/format';
import { animatedSprite, officialArtwork } from '../../core/api/pokeapi-endpoints';
import { spriteUrl } from '../../core/utils/dex';
import { TypeBadgeComponent } from '../../core/ui/type-badge/type-badge';
import { IconComponent } from '../../core/ui/icon/icon';
import type { PokedexEntry } from '../../core/models/pokemon.model';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

const REDUCED_MOTION =
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface QuickviewRequest {
  readonly entry: PokedexEntry;
  readonly rect: DOMRect;
}

/** Pokédex grid tile: type-themed, skeleton-loaded, shiny-aware, with a 3D tilt,
 *  an animated sprite on hover and a quick-view trigger. */
@Component({
  selector: 'pv-pokemon-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, RouterLink, TypeBadgeComponent, IconComponent],
  template: `
    <a
      class="card"
      [class.loaded]="loaded()"
      [class.hover]="hovering()"
      [class.fav]="favorite()"
      [class.shiny]="shiny()"
      [class.compact]="layout() === 'compact'"
      [class.list]="layout() === 'list'"
      [style.--t1]="t1()"
      [style.--t2]="t2()"
      [style.animation-delay]="delay()"
      [attr.data-id]="entry().id"
      [routerLink]="['/pokemon', entry().id]"
      (pointerleave)="onLeave($event)"
      (pointerenter)="hovering.set(true)"
    >
      <span class="sheen" aria-hidden="true"></span>
      <span class="holo" aria-hidden="true"></span>

      <div class="top">
        <span class="num">{{ id() }}</span>
        <span class="badges">
          @if (caught()) {
            <span
              class="dot caught"
              role="img"
              [attr.title]="'Caught' | t"
              [attr.aria-label]="'Caught' | t"
              ><pv-icon name="check"
            /></span>
          }
          <button
            class="fav-btn"
            type="button"
            [class.on]="favorite()"
            [attr.aria-pressed]="favorite()"
            [attr.aria-label]="'Toggle favorite' | t"
            (click)="onFav($event)"
          >
            <pv-icon name="heart" />
          </button>
        </span>
      </div>

      <div class="art">
        @if (!loaded()) {
          <span class="skeleton" aria-hidden="true"></span>
        }
        <img
          class="still"
          [src]="art()"
          [alt]="name()"
          [attr.width]="layout() === 'list' ? 96 : 475"
          [attr.height]="layout() === 'list' ? 96 : 475"
          loading="lazy"
          decoding="async"
          (load)="loaded.set(true)"
          (error)="onError($event)"
        />
        @if (hovering() && !animFail()) {
          <img
            decoding="async"
            class="anim"
            [src]="animSrc()"
            [alt]="''"
            aria-hidden="true"
            (error)="animFail.set(true)"
          />
        }
      </div>

      <span class="name">{{ name() }}</span>
      @if (entry().types.length) {
        <div class="types">
          @for (t of entry().types; track t) {
            <pv-type-badge [type]="t" size="sm" />
          }
        </div>
      }

      <button
        class="info"
        type="button"
        [attr.aria-label]="'Quick view' | t"
        (click)="onInfo($event)"
      >
        <pv-icon name="search" />
      </button>
      <button
        class="compare-btn"
        type="button"
        [class.on]="inCompare()"
        [attr.aria-label]="'Add to compare' | t"
        [attr.title]="'Compare' | t"
        (click)="onCompare($event)"
      >
        ⇄
      </button>
    </a>
  `,
  styleUrl: './pokemon-card.scss',
})
export class PokemonCardComponent {
  readonly entry = input.required<PokedexEntry>();
  readonly index = input<number>(0);
  readonly shiny = input<boolean>(false);
  readonly layout = input<'gallery' | 'compact' | 'list'>('gallery');
  readonly favorite = input<boolean>(false);
  readonly caught = input<boolean>(false);
  readonly inCompare = input<boolean>(false);
  readonly quickview = output<QuickviewRequest>();
  readonly favoriteToggle = output<number>();
  readonly compareToggle = output<number>();

  protected readonly loaded = signal(false);
  protected readonly hovering = signal(false);
  protected readonly animFail = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected id = () => padId(this.entry().id);
  protected name = () => titleCase(this.entry().name);
  /** The 64 px list rows get the small game sprite instead of the 475 px artwork. */
  protected art = computed(() => {
    const id = this.entry().id;
    if (this.layout() === 'list') return spriteUrl(id, this.shiny());
    return this.shiny() ? officialArtwork(id, true) : this.entry().artwork;
  });
  protected animSrc = computed(() => animatedSprite(this.entry().id, this.shiny()));
  protected t1 = computed(() => typeColorVar(this.entry().types[0] ?? 'normal'));
  protected t2 = computed(() =>
    typeColorVar(this.entry().types[1] ?? this.entry().types[0] ?? 'normal'),
  );
  protected delay = computed(() => (REDUCED_MOTION ? '0ms' : `${(this.index() % 24) * 22}ms`));

  constructor() {
    // Re-test the animated sprite when shiny mode flips (a shiny GIF may differ).
    effect(() => {
      this.shiny();
      this.animFail.set(false);
    });
    // The tilt is pure CSS (variables on the card). The pointer listener is native, outside the
    // template, so moving the mouse never runs change detection.
    if (!REDUCED_MOTION) {
      afterNextRender(() => {
        const card = this.host.nativeElement.querySelector<HTMLElement>('.card');
        if (!card) return;
        const move = (event: PointerEvent) => tiltCard(card, event);
        card.addEventListener('pointermove', move, { passive: true });
        this.destroyRef.onDestroy(() => card.removeEventListener('pointermove', move));
      });
    }
  }

  private readonly destroyRef = inject(DestroyRef);

  protected onLeave(event: PointerEvent): void {
    this.hovering.set(false);
    const el = event.currentTarget as HTMLElement;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  }

  protected onInfo(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const card = (event.currentTarget as HTMLElement).closest('.card') as HTMLElement;
    this.quickview.emit({ entry: this.entry(), rect: card.getBoundingClientRect() });
  }

  protected onFav(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.favoriteToggle.emit(this.entry().id);
  }

  protected onCompare(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.compareToggle.emit(this.entry().id);
  }

  protected onError(event: Event): void {
    const img = event.target as HTMLImageElement;
    const fallback = officialArtwork(this.entry().id, this.shiny());
    if (img.src !== fallback) img.src = fallback;
    this.loaded.set(true);
  }
}

/** Write the tilt, sheen and holo angle for a pointer position as CSS variables. */
export function tiltCard(el: HTMLElement, event: Pick<PointerEvent, 'clientX' | 'clientY'>): void {
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const px = (event.clientX - r.left) / r.width;
  const py = (event.clientY - r.top) / r.height;
  el.style.setProperty('--rx', `${((0.5 - py) * 12).toFixed(2)}deg`);
  el.style.setProperty('--ry', `${((px - 0.5) * 12).toFixed(2)}deg`);
  el.style.setProperty('--mx', `${px * 100}%`);
  el.style.setProperty('--my', `${py * 100}%`);
  // pointer angle drives the holo rainbow so it shifts as you sweep the card
  el.style.setProperty('--ha', `${Math.round((px - 0.5) * 60 + (py - 0.5) * 40)}deg`);
}
