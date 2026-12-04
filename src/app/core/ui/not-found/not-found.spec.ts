import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { NotFoundComponent } from './not-found';

describe('NotFoundComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', children: [] },
          { path: '**', component: NotFoundComponent },
        ]),
      ],
    });
  });

  it('renders a not-found page for an unknown address and keeps the URL', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/no/such-page');
    const el = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('h1')!.textContent!.trim()).toBe('Page not found');
    expect(el.querySelector('code')!.textContent).toBe('/no/such-page');
    expect(TestBed.inject(Router).url).toBe('/no/such-page');
  });

  it('offers a way back home and to the Pokédex', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/typo');
    const el = harness.routeNativeElement as HTMLElement;
    const hrefs = Array.from(el.querySelectorAll('a.btn')).map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/pokedex']);
  });
});
