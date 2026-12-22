/**
 * German UI for component specs: a tiny species, move and ability list served through a stubbed
 * `fetch`. (core/ui/german-names.testing.ts replaces the loader instead, for specs that must not
 * touch `fetch`.)
 */
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SpeciesNamesService } from '../app/core/api/species-names';
import { I18nService } from '../app/core/i18n/i18n.service';

const NAMES: readonly (readonly [id: number, slug: string, de: string])[] = [
  [4, 'charmander', 'Glumanda'],
  [5, 'charmeleon', 'Glutexo'],
  [6, 'charizard', 'Glurak'],
  [25, 'pikachu', 'Pikachu'],
  [133, 'eevee', 'Evoli'],
];

/** Switch the UI to German and wait for the names (index = dex number - 1). */
export async function german(): Promise<void> {
  const de: string[] = [];
  const slugs: string[] = [];
  for (const [id, slug, name] of NAMES) {
    slugs[id - 1] = slug;
    de[id - 1] = name;
  }
  const body = JSON.stringify({
    moves: { flamethrower: 'Flammenwurf', ember: 'Glut' },
    abilities: {},
    slugs: Array.from(slugs, (x) => x ?? ''),
    de: Array.from(de, (x) => x ?? ''),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(body))),
  );
  await TestBed.inject(I18nService).set('de');
  await TestBed.inject(SpeciesNamesService).load();
}
