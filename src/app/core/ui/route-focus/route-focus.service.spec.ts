import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, RouterOutlet, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RouteFocusService } from './route-focus.service';

@Component({ template: `<h1>Alpha</h1>` })
class AlphaPage {}

@Component({
  template: `<h1>Beta</h1>
    <button type="button">go</button>`,
})
class BetaPage {}

@Component({ template: `<p>No heading here</p>` })
class PlainPage {}

@Component({
  imports: [RouterOutlet],
  template: `<button id="nav" type="button">nav</button>
    <main id="main-content" tabindex="-1"><router-outlet /></main>`,
})
class ShellHost {}

describe('RouteFocusService', () => {
  let stop: () => void = () => undefined;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'alpha', title: 'Alpha page', component: AlphaPage },
          { path: 'beta', title: 'Beta page', component: BetaPage },
          { path: 'plain', title: 'Plain page', component: PlainPage },
        ]),
      ],
    });
  });
  afterEach(() => {
    stop();
    document.body.innerHTML = '';
  });

  async function boot() {
    const fixture = TestBed.createComponent(ShellHost);
    document.body.appendChild(fixture.nativeElement);
    const svc = TestBed.inject(RouteFocusService);
    stop = svc.start();
    const router = TestBed.inject(Router);
    const go = async (url: string) => {
      await router.navigateByUrl(url);
      fixture.detectChanges();
      await fixture.whenStable();
      await Promise.resolve();
    };
    const nav = (fixture.nativeElement as HTMLElement).querySelector('#nav') as HTMLButtonElement;
    return { fixture, svc, go, nav };
  }

  it('leaves focus alone on the first navigation (page load)', async () => {
    const { go, nav } = await boot();
    nav.focus();
    await go('/alpha');
    expect(document.activeElement).toBe(nav);
  });

  it('moves focus to the new page heading and announces its title', async () => {
    const { go, nav, svc } = await boot();
    await go('/alpha');
    nav.focus();
    await go('/beta');
    const h1 = document.querySelector('main h1') as HTMLElement;
    expect(h1.textContent).toBe('Beta');
    expect(document.activeElement).toBe(h1);
    expect(h1.getAttribute('tabindex')).toBe('-1');
    expect(svc.announcement()).toBe('Beta page');
  });

  it('falls back to the main landmark when the page has no heading', async () => {
    const { go } = await boot();
    await go('/alpha');
    await go('/plain');
    expect(document.activeElement?.id).toBe('main-content');
  });

  it('ignores query-only changes on the same page', async () => {
    const { go, nav } = await boot();
    await go('/alpha');
    nav.focus();
    await go('/alpha?sort=name');
    expect(document.activeElement).toBe(nav);
  });

  it('does not pull focus out of an open dialog', async () => {
    const { go } = await boot();
    await go('/alpha');
    const dialog = document.createElement('div');
    dialog.setAttribute('aria-modal', 'true');
    const inside = document.createElement('button');
    dialog.appendChild(inside);
    document.body.appendChild(dialog);
    inside.focus();
    await go('/beta');
    expect(document.activeElement).toBe(inside);
  });
});
