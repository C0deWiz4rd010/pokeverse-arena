import type { Route } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { DE } from '../i18n/de.bundle';
import { APP_PAGES, NAV_GROUPS, NAV_PAGES, NAV_SECTIONS, pageByPath } from './app-pages';
import { HOME_PAGES, PAGE_DETAILS } from './page-details';

/** Pages that can be opened but are not finished: no menu and no search may name them. */
const isListed = (r: Route) => !r.data?.['unlisted'];

describe('APP_PAGES registry', () => {
  it('has one entry per page route', () => {
    const paths = routes
      .filter(
        (r) => r.path !== undefined && !r.redirectTo && !r.path.includes(':') && r.path !== '**',
      )
      .filter(isListed)
      .map((r) => '/' + r.path);
    for (const path of paths) expect(pageByPath(path), path).toBeDefined();
  });

  it('does not name a page that is not finished', () => {
    const hidden = routes.filter((r) => !isListed(r)).map((r) => '/' + r.path);
    expect(hidden.filter((path) => pageByPath(path))).toEqual([]);
  });

  it('has unique paths', () => {
    const paths = APP_PAGES.map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('lists Stat Showdown for the palette and the nav', () => {
    expect(pageByPath('/showdown')?.title).toBe('Stat Showdown');
    expect(NAV_PAGES.some((p) => p.path === '/showdown')).toBe(true);
  });

  it('lists every page route exactly once in the grouped navigation', () => {
    // Not destinations of their own: Home (the brand link), detail pages and "not found".
    const expected = routes
      .filter((r) => r.path && !r.redirectTo && !r.path.includes(':') && r.path !== '**')
      .filter(isListed)
      .map((r) => '/' + r.path);
    const listed = NAV_SECTIONS.flatMap((s) => s.pages.map((p) => p.path));
    expect([...listed].sort()).toEqual([...expected].sort());
    expect(NAV_PAGES.map((p) => p.path)).toEqual(listed);
  });

  it('orders the groups and their pages', () => {
    expect(NAV_GROUPS.map((g) => g.id)).toEqual([
      'pokedex',
      'battle',
      'adventure',
      'lab',
      'profile',
    ]);
    expect(NAV_SECTIONS.map((s) => s.pages.map((p) => p.path.slice(1)))).toEqual([
      ['pokedex', 'showcase', 'world', 'forms'],
      ['battle', 'duel', 'arena', 'tournaments', 'spire', 'odyssey', 'showdown'],
      ['adventure', 'play', 'daybook', 'safari', 'poker', 'hatchery', 'rift'],
      ['team-builder', 'team', 'type-lab', 'damage-calc', 'fusion', 'contest'],
      ['profile', 'settings', 'diary', 'shop'],
    ]);
  });

  it('has details for exactly the registered pages', () => {
    expect(Object.keys(PAGE_DETAILS).sort()).toEqual(APP_PAGES.map((p) => p.path).sort());
  });

  // The palette translates these as data, so the i18n check does not see them.
  it.each(APP_PAGES.map((p) => [p.path, p] as const))(
    'can be found in German: "%s"',
    (path, page) => {
      for (const text of [page.title, page.hint, page.navLabel])
        expect(DE[text]?.trim(), text).toBeTruthy();
      const words = DE[PAGE_DETAILS[path]!.keywords];
      expect(words?.trim(), 'German search words').toBeTruthy();
      // The typed text is lower-cased before it is compared.
      expect(words).toBe(words!.toLowerCase());
    },
  );

  it('derives the Home cards from the registry', () => {
    expect(HOME_PAGES.length).toBeGreaterThan(10);
    expect(HOME_PAGES.every((p) => p.home.title && p.home.text)).toBe(true);
    expect(HOME_PAGES.some((p) => p.path === '/')).toBe(false);
  });
});
