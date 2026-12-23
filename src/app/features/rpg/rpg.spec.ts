import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RpgComponent } from './rpg';
import { RpgService } from './rpg.service';
import { INPUT_HUB } from '../../core/input/input-hub';
import { OverworldComponent } from './overworld/overworld';
import { By } from '@angular/platform-browser';

/** jsdom has no WebGL, so the shell uses the canvas renderer; mounting and pausing are the same. */
describe('RpgComponent overworld lifetime', () => {
  let svc: RpgService;
  let fixture: ComponentFixture<RpgComponent>;
  let frames: number;
  let cancelled: number;

  beforeEach(() => {
    localStorage.clear();
    frames = 0;
    cancelled = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => ++frames);
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => void cancelled++);
    svc = TestBed.inject(RpgService);
    svc.newGame('Red', 1);
    svc.dialogue.set(null);
    svc.phase.set('overworld');
    fixture = TestBed.createComponent(RpgComponent);
    document.body.appendChild(fixture.nativeElement);
  });
  afterEach(() => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    vi.restoreAllMocks();
  });

  async function render(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }
  const el = () => fixture.nativeElement as HTMLElement;
  const overworld = () => fixture.debugElement.query(By.directive(OverworldComponent))?.componentInstance as OverworldComponent | undefined;
  const stage = () => el().querySelector<HTMLElement>('.ow-stage');

  it('stays mounted, hidden and paused under the menu and resumes the same instance', async () => {
    await render();
    const first = overworld()!;
    expect(first).toBeDefined();
    expect(stage()!.hidden).toBe(false);
    el().querySelector<HTMLButtonElement>('.ow-menu')!.focus();
    const before = cancelled;
    svc.openMenu();
    await render();
    expect(overworld()).toBe(first);
    expect(stage()!.hidden).toBe(true);
    expect(stage()!.hasAttribute('inert')).toBe(true);
    expect(cancelled).toBeGreaterThan(before);
    expect(stage()!.contains(document.activeElement)).toBe(false);
    expect(TestBed.inject(INPUT_HUB).level()).toBe('menu');

    const running = frames;
    svc.game.set({ ...svc.game()!, map: 'home-town', x: 7, y: 5 });
    svc.closeMenu();
    await render();
    expect(overworld()).toBe(first);
    expect(stage()!.hidden).toBe(false);
    expect(frames).toBeGreaterThan(running);
    expect((first as unknown as { movement: { tween: { x: number; y: number } } }).movement.tween).toMatchObject({ x: 7, y: 5 });
    expect(TestBed.inject(INPUT_HUB).level()).toBe('overworld');
  });

  it('pauses visibly under the evolution scene', async () => {
    await render();
    vi.spyOn(svc, 'applyEvolution').mockResolvedValue();
    svc.evolutions.set([{ uid: 'a', from: 'charmander', fromId: 4, to: 'charmeleon', toId: 5, level: 16 }]);
    svc.phase.set('evolve');
    await render();
    expect(stage()!.hidden).toBe(false);
    expect(el().querySelector('pv-overworld')!.hasAttribute('inert')).toBe(true);
  });

  it('is destroyed at the title and mounts late when a battle is resumed first', async () => {
    await render();
    const first = overworld()!;
    svc.exitToTitle();
    await render();
    expect(stage()).toBeNull();
    expect(TestBed.inject(INPUT_HUB).level()).toBeNull();
    svc.phase.set('menu');
    await render();
    expect(stage()).toBeNull();
    svc.phase.set('overworld');
    await render();
    expect(overworld()).toBeDefined();
    expect(overworld()).not.toBe(first);
  });
});
