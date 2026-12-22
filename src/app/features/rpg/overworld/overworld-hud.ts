import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RpgService } from '../rpg.service';
import type { WeatherKind } from '../../../game/rpg/rpg-types';
import { timeBand, type TimeBand } from '../../../game/rpg/time';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { OwPartyHudComponent } from './party-hud';
import type { OverworldInput } from './input';

/**
 * Everything drawn over the map, shared by the Pixi and the canvas renderer: location with
 * weather and time, area banner, toast, party, menu button and the touch controls.
 */
@Component({
  selector: 'pv-ow-hud',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, OwPartyHudComponent],
  template: `
    @if (svc.map(); as m) { <div class="ow-loc">{{ m.name | t }}@if (weatherIcon(m.weather); as wi) { <span class="ow-wx">{{ wi }}</span> }<span class="ow-wx" [title]="'It is {0}' | t: [(band() | t)]">{{ timeIcon() }}</span>@if (svc.nuzlocke()) { <span class="ow-wx" [attr.title]="'Nuzlocke run' | t">💀</span> }@if (svc.comboHud(); as ch) { <span class="ow-wx" [attr.title]="'Catch combo — keep catching the same species!' | t">🔗 {{ ch }}</span> }</div> }
    @if (banner(); as b) { <div class="ow-banner" aria-hidden="true">{{ b | t }}</div> }
    @if (svc.toast(); as t) { <div class="ow-toast" role="status">{{ t }}</div> }
    <pv-ow-party-hud />
    <button class="ow-menu" type="button" (click)="svc.openMenu()" [attr.aria-label]="'Menu' | t">☰</button>
    <button class="ow-map" type="button" (click)="svc.openMap()" [attr.aria-label]="'World map' | t" [attr.title]="'World map (M)' | t">🗺</button>
    <!-- touch controls -->
    <div class="pad" aria-hidden="true">
      <button class="pad-btn up" (pointerdown)="controls().press('up', $event)" (pointerup)="controls().release('up')" (pointerleave)="controls().release('up')" (pointercancel)="controls().release('up')">▲</button>
      <button class="pad-btn left" (pointerdown)="controls().press('left', $event)" (pointerup)="controls().release('left')" (pointerleave)="controls().release('left')" (pointercancel)="controls().release('left')">◀</button>
      <button class="pad-btn right" (pointerdown)="controls().press('right', $event)" (pointerup)="controls().release('right')" (pointerleave)="controls().release('right')" (pointercancel)="controls().release('right')">▶</button>
      <button class="pad-btn down" (pointerdown)="controls().press('down', $event)" (pointerup)="controls().release('down')" (pointerleave)="controls().release('down')" (pointercancel)="controls().release('down')">▼</button>
    </div>
    <div class="ab" aria-hidden="true">
      <button class="ab-btn r" [class.on]="controls().touchRun()" (pointerdown)="controls().toggleRun($event)" [attr.title]="'Run faster' | t">🏃</button>
      <button class="ab-btn a" (pointerdown)="controls().interact($event)">A</button>
      <button class="ab-btn b" (pointerdown)="controls().menu($event)">B</button>
    </div>
  `,
  styleUrl: './overworld-hud.scss',
})
export class OverworldHudComponent {
  protected readonly svc = inject(RpgService);
  /** The renderer's input, which the touch controls drive. */
  readonly controls = input.required<OverworldInput>();
  /** Area name announced on entering a map (empty: none). */
  readonly banner = input('');

  protected weatherIcon(w?: WeatherKind): string {
    return w === 'rain' ? '🌧' : w === 'snow' ? '❄' : w === 'sun' ? '☀' : w === 'sandstorm' ? '🌪' : '';
  }
  protected band(): TimeBand {
    return timeBand();
  }
  protected timeIcon(): string {
    return this.band() === 'night' ? '🌙' : '🌞';
  }
}
