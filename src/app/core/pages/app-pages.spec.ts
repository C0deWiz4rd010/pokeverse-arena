import { describe, expect, it } from 'vitest';
import { routes } from '../../app.routes';
import { APP_PAGES, HOME_PAGES, NAV_PAGES, pageByPath } from './app-pages';

describe('APP_PAGES registry', () => {
  it('has one entry per page route', () => {
    const paths = routes
      .filter(
        (r) => r.path !== undefined && !r.redirectTo && !r.path.includes(':') && r.path !== '**',
      )
      .map((r) => '/' + r.path);
    for (const path of paths) expect(pageByPath(path), path).toBeDefined();
  });

  it('has unique paths', () => {
    const paths = APP_PAGES.map((p) => p.path);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it('lists Stat Showdown for the palette and the nav', () => {
    expect(pageByPath('/showdown')?.title).toBe('Stat Showdown');
    expect(NAV_PAGES.some((p) => p.path === '/showdown')).toBe(true);
  });

  it('derives the Home cards from the registry', () => {
    expect(HOME_PAGES.length).toBeGreaterThan(10);
    expect(HOME_PAGES.every((p) => p.home.title && p.home.text)).toBe(true);
    expect(HOME_PAGES.some((p) => p.path === '/')).toBe(false);
  });
});
