import { afterEach, describe, expect, it } from 'vitest';
import type { PadState } from '../../core/input/gamepad';
import { drivePanel } from './pad';

type Box = readonly [left: number, top: number];

/** A shop in two columns: cards and own charms left, offers and deck right, and the bar below. */
const PLACES: Readonly<Record<string, Box>> = {
  details: [900, 0],
  'card-0': [0, 300],
  'card-1': [150, 300],
  'card-2': [300, 300],
  'charm-0': [900, 100],
  'charm-1': [900, 160],
  evolve: [890, 270],
  release: [900, 340],
  look: [500, 400],
  'sell-0': [350, 500],
  'sell-1': [350, 560],
  go: [500, 700],
};
const ORDER = Object.keys(PLACES);

describe('up and down with the gamepad in two columns', () => {
  afterEach(() => document.querySelector('#shop')?.remove());

  /** jsdom has no layout, so every button brings its place along. */
  const open = () => {
    const shop = document.createElement('section');
    shop.id = 'shop';
    const button = (id: string) => `<button id="${id}">${id}</button>`;
    const section = (...ids: string[]) => `<section>${ids.map(button).join('')}</section>`;
    shop.innerHTML = [
      button('details'),
      section('card-0', 'card-1', 'card-2'),
      section('charm-0', 'charm-1'),
      section('evolve', 'release', 'look'),
      section('sell-0', 'sell-1'),
      `<div class="bar">${button('go')}</div>`,
    ].join('');
    document.body.append(shop);
    for (const [id, [left, top]] of Object.entries(PLACES)) {
      const el = shop.querySelector<HTMLElement>(`#${id}`)!;
      const box = new DOMRect(left, top, 100, 44);
      el.getBoundingClientRect = () => box;
      el.getClientRects = () => [box] as unknown as DOMRectList;
    }
    return (from: string, nav: 'up' | 'down') => {
      shop.querySelector<HTMLElement>(`#${from}`)!.focus();
      drivePanel(shop, { nav, aPressed: false, bPressed: false } as PadState);
      return document.activeElement!.id;
    };
  };

  it('stay with what lies right below or above', () => {
    const step = open();
    expect(step('evolve', 'down')).toBe('release');
    expect(step('release', 'down')).toBe('look');
    expect(step('release', 'up')).toBe('evolve');
    expect(step('charm-0', 'down')).toBe('charm-1');
    expect(step('card-1', 'down')).toBe('charm-0');
  });

  it.each(['down', 'up'] as const)('reach every section (%s)', (nav) => {
    const step = open();
    const seen = new Set<string>();
    let at = 'details';
    for (let i = 0; i < ORDER.length; i++) seen.add((at = step(at, nav)));
    // Of the three cards in a row one is on the way; left and right go to the others.
    const cards = [...seen].filter((id) => id.startsWith('card-'));
    expect(cards).toHaveLength(1);
    expect([...seen].filter((id) => !id.startsWith('card-')).sort()).toEqual(
      ORDER.filter((id) => !id.startsWith('card-')).sort(),
    );
  });
});
