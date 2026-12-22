import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EvolutionComponent } from './evolution';
import { RpgService } from '../rpg.service';

const ENTRY = { uid: 'a', from: 'charmander', fromId: 4, to: 'charmeleon', toId: 5, level: 16 };

describe('EvolutionComponent', () => {
  const svc = {
    evolutions: () => [ENTRY],
    applyEvolution: vi.fn(() => Promise.resolve()),
    finishEvolutions: vi.fn(),
  };

  beforeEach(() => {
    vi.useFakeTimers();
    svc.applyEvolution.mockClear();
    svc.finishEvolutions.mockClear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: RpgService, useValue: svc }] });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function mount() {
    const f = TestBed.createComponent(EvolutionComponent);
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    return f;
  }
  const tap = (el: HTMLElement) => el.querySelector<HTMLElement>('.evo')!.click();

  it('a tap during the animation still evolves', async () => {
    const f = await mount();
    tap(f.nativeElement as HTMLElement);
    expect(svc.applyEvolution).toHaveBeenCalledWith('a', 'charmeleon', 5);
    expect(svc.finishEvolutions).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(0);
    tap(f.nativeElement as HTMLElement);
    expect(svc.finishEvolutions).toHaveBeenCalledOnce();
    expect(svc.applyEvolution).toHaveBeenCalledOnce();
  });

  it('plays through on its own', async () => {
    await mount();
    await vi.advanceTimersByTimeAsync(4000);
    expect(svc.applyEvolution).toHaveBeenCalledOnce();
    expect(svc.finishEvolutions).toHaveBeenCalledOnce();
  });

  it('waits for the button with reduced motion', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const f = await mount();
    f.detectChanges();
    await vi.advanceTimersByTimeAsync(10000);
    expect(svc.applyEvolution).toHaveBeenCalledOnce();
    expect(svc.finishEvolutions).not.toHaveBeenCalled();
    (f.nativeElement as HTMLElement).querySelector('button')!.click();
    expect(svc.finishEvolutions).toHaveBeenCalledOnce();
  });
});
